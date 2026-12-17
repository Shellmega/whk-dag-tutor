#!/usr/bin/env python3
"""Multi-format learning material extractor for whk-dag-tutor.

Priority order:
  1. PDF (PyMuPDF/fitz -> pypdf -> pdfplumber -> mineru CLI -> metadata fallback)
  2. PPTX (zero-dependency zipfile + XML parser for slides & speaker notes); .ppt -> conversion hint
  3. DOCX (zero-dependency zipfile + XML parser), Markdown, TXT, Images (pure-Python dimension parser)

Outputs structured JSON with both full extracted sections/chunks and a ready-to-use
`materials` array matching `schema/dag.schema.json`.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

SUPPORTED_EXT_TO_FORMAT: dict[str, str] = {
    ".pdf": "pdf",
    ".pptx": "pptx",
    ".ppt": "ppt",
    ".md": "md",
    ".markdown": "md",
    ".txt": "txt",
    ".text": "txt",
    ".docx": "docx",
    ".png": "image",
    ".jpg": "image",
    ".jpeg": "image",
    ".webp": "image",
    ".gif": "image",
    ".bmp": "image",
}

FORMAT_PRIORITY = {
    "pdf": 0,
    "pptx": 1,
    "ppt": 2,
    "docx": 3,
    "md": 4,
    "txt": 5,
    "image": 6,
    "other": 7,
}


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def normalize_whitespace(text: str) -> str:
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    cleaned: list[str] = []
    blank_run = 0
    for line in lines:
        if not line:
            blank_run += 1
            if blank_run <= 1:
                cleaned.append("")
        else:
            blank_run = 0
            cleaned.append(line)
    return "\n".join(cleaned).strip()


def read_text_with_fallback(path: Path) -> tuple[str, list[str]]:
    warnings: list[str] = []
    for encoding in ("utf-8-sig", "utf-8", "gb18030", "latin-1"):
        try:
            text = path.read_text(encoding=encoding)
            if encoding not in ("utf-8-sig", "utf-8"):
                warnings.append(f"文件非 UTF-8 编码，已按 {encoding} 回退读取。")
            return text, warnings
        except UnicodeDecodeError:
            continue
    raw = path.read_bytes()
    warnings.append("文件编码无法识别，已按 UTF-8 忽略错误字节读取。")
    return raw.decode("utf-8", errors="replace"), warnings


def build_chunks(sections: list[dict[str, Any]], max_chars: int, mat_id: str) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    chunk_idx = 1
    for sec in sections:
        parts: list[str] = []
        title = (sec.get("title") or "").strip()
        content = (sec.get("content") or "").strip()
        notes = (sec.get("notes") or "").strip()
        if title:
            parts.append(f"## {title}")
        if content:
            parts.append(content)
        if notes:
            parts.append(f"[讲稿备注]\n{notes}")
        full_text = "\n\n".join(parts).strip()
        if not full_text:
            continue
        locator = str(sec.get("locator") or f"sec-{sec.get('index', chunk_idx)}")
        if len(full_text) <= max_chars:
            chunks.append(
                {
                    "chunkId": f"{mat_id}_c{chunk_idx:03d}",
                    "locator": locator,
                    "charCount": len(full_text),
                    "text": full_text,
                }
            )
            chunk_idx += 1
        else:
            start = 0
            part_no = 1
            while start < len(full_text):
                end = min(start + max_chars, len(full_text))
                if end < len(full_text):
                    split_at = full_text.rfind("\n", start + max_chars // 2, end)
                    if split_at != -1:
                        end = split_at
                piece = full_text[start:end].strip()
                if piece:
                    chunks.append(
                        {
                            "chunkId": f"{mat_id}_c{chunk_idx:03d}",
                            "locator": f"{locator}#part-{part_no}",
                            "charCount": len(piece),
                            "text": piece,
                        }
                    )
                    chunk_idx += 1
                    part_no += 1
                start = end
    return chunks


def make_summary(sections: list[dict[str, Any]], fallback_note: str) -> str:
    for sec in sections:
        text = (sec.get("content") or sec.get("title") or "").strip()
        if text:
            flat = re.sub(r"\s+", " ", text)
            return flat[:180] + ("..." if len(flat) > 180 else "")
    return fallback_note


def estimate_pdf_pages_from_bytes(raw: bytes) -> int:
    # Heuristic count of /Type /Page dictionary entries (excluding /Pages)
    matches = re.findall(rb"/Type\s*/Page(?![a-zA-Z0-9_])", raw)
    return len(matches)


def extract_pdf(path: Path) -> dict[str, Any]:
    warnings: list[str] = []
    sections: list[dict[str, Any]] = []
    page_count = 0
    method = "fallback_metadata_only"
    title = path.stem

    # 1. PyMuPDF (fitz)
    try:
        import fitz  # type: ignore

        doc = fitz.open(str(path))
        try:
            page_count = len(doc)
            meta_title = (doc.metadata or {}).get("title") if isinstance(doc.metadata, dict) else None
            if meta_title and str(meta_title).strip():
                title = str(meta_title).strip()
            non_empty_pages = 0
            for idx, page in enumerate(doc, start=1):
                text = normalize_whitespace(page.get_text("text") or "")
                if len(text) >= 20:
                    non_empty_pages += 1
                sections.append(
                    {
                        "index": idx,
                        "locator": f"p.{idx}",
                        "title": f"Page {idx}",
                        "content": text,
                    }
                )
            method = "pymupdf"
            if page_count > 0 and non_empty_pages / page_count < 0.35:
                warnings.append(
                    "PDF 大部分页面提取文本极少，疑似扫描版或公式/图像密集型文档；建议配合 MinerU 或多模态读图逐页补充。"
                )
            return {
                "title": title,
                "pageCount": page_count,
                "extractionMethod": method,
                "sections": sections,
                "warnings": warnings,
                "metadata": {"nonEmptyPages": non_empty_pages},
            }
        finally:
            doc.close()
    except ImportError:
        pass
    except Exception as exc:
        warnings.append(f"PyMuPDF 解析失败，尝试下一解析器: {exc}")

    # 2. pypdf
    try:
        import pypdf  # type: ignore

        reader = pypdf.PdfReader(str(path))
        page_count = len(reader.pages)
        meta = reader.metadata
        if meta and getattr(meta, "title", None):
            title = str(meta.title).strip() or title
        non_empty_pages = 0
        for idx, page in enumerate(reader.pages, start=1):
            text = normalize_whitespace(page.extract_text() or "")
            if len(text) >= 20:
                non_empty_pages += 1
            sections.append(
                {
                    "index": idx,
                    "locator": f"p.{idx}",
                    "title": f"Page {idx}",
                    "content": text,
                }
            )
        method = "pypdf"
        if page_count > 0 and non_empty_pages / page_count < 0.35:
            warnings.append(
                "PDF 大部分页面提取文本极少，疑似扫描版或公式/图像密集型文档；建议配合 MinerU 或多模态读图逐页补充。"
            )
        return {
            "title": title,
            "pageCount": page_count,
            "extractionMethod": method,
            "sections": sections,
            "warnings": warnings,
            "metadata": {"nonEmptyPages": non_empty_pages},
        }
    except ImportError:
        pass
    except Exception as exc:
        warnings.append(f"pypdf 解析失败，尝试下一解析器: {exc}")

    # 3. pdfplumber
    try:
        import pdfplumber  # type: ignore

        with pdfplumber.open(str(path)) as pdf:
            page_count = len(pdf.pages)
            non_empty_pages = 0
            for idx, page in enumerate(pdf.pages, start=1):
                text = normalize_whitespace(page.extract_text() or "")
                if len(text) >= 20:
                    non_empty_pages += 1
                sections.append(
                    {
                        "index": idx,
                        "locator": f"p.{idx}",
                        "title": f"Page {idx}",
                        "content": text,
                    }
                )
        method = "pdfplumber"
        if page_count > 0 and non_empty_pages / page_count < 0.35:
            warnings.append(
                "PDF 大部分页面提取文本极少，疑似扫描版或公式/图像密集型文档；建议配合 MinerU 或多模态读图逐页补充。"
            )
        return {
            "title": title,
            "pageCount": page_count,
            "extractionMethod": method,
            "sections": sections,
            "warnings": warnings,
            "metadata": {"nonEmptyPages": non_empty_pages},
        }
    except ImportError:
        pass
    except Exception as exc:
        warnings.append(f"pdfplumber 解析失败，尝试下一解析器: {exc}")

    # 4. Local mineru CLI
    mineru_bin = shutil.which("mineru")
    if mineru_bin:
        try:
            with tempfile.TemporaryDirectory(prefix="whk_mineru_") as tmp_dir:
                proc = subprocess.run(
                    [mineru_bin, "-p", str(path), "-o", tmp_dir],
                    capture_output=True,
                    text=True,
                    timeout=180,
                )
                if proc.returncode == 0:
                    md_files = sorted(Path(tmp_dir).rglob("*.md"))
                    if md_files:
                        md_text, md_warn = read_text_with_fallback(md_files[0])
                        warnings.extend(md_warn)
                        parsed_md = split_markdown_sections(md_text, fallback_title=title)
                        raw_bytes = path.read_bytes()
                        est_pages = estimate_pdf_pages_from_bytes(raw_bytes)
                        return {
                            "title": parsed_md["title"],
                            "pageCount": est_pages,
                            "extractionMethod": "mineru_cli",
                            "sections": parsed_md["sections"],
                            "warnings": warnings,
                            "metadata": {"estimatedPageCount": est_pages},
                        }
                else:
                    warnings.append(f"本地 mineru CLI 返回非零退出码 ({proc.returncode})，已降级处理。")
        except Exception as exc:
            warnings.append(f"调用本地 mineru CLI 失败，已降级处理: {exc}")

    # 5. Graceful fallback (no third-party PDF library available)
    raw_bytes = path.read_bytes()
    est_pages = estimate_pdf_pages_from_bytes(raw_bytes)
    warnings.append(
        "当前 Python 环境未安装 PDF 解析库（fitz/pypdf/pdfplumber）且未检测到可用 mineru CLI，已降级为仅输出元数据。"
        "建议安装 `pip install pymupdf`（或 `pip install pypdf`），或在对话中使用 MinerU 技能 / 多模态读图直接解析该 PDF。"
    )
    return {
        "title": title,
        "pageCount": est_pages,
        "extractionMethod": "fallback_metadata_only",
        "sections": [],
        "warnings": warnings,
        "metadata": {
            "estimatedPageCount": est_pages,
            "fileSizeBytes": len(raw_bytes),
            "needsExternalPdfReader": True,
        },
    }


def _local_name(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1]
    return tag


def _extract_drawingml_paragraphs(elem: ET.Element) -> list[str]:
    paragraphs: list[str] = []
    for node in elem.iter():
        if _local_name(node.tag) == "p":
            runs: list[str] = []
            for child in node.iter():
                lname = _local_name(child.tag)
                if lname == "t" and child.text:
                    runs.append(child.text)
                elif lname == "br":
                    runs.append("\n")
                elif lname == "tab":
                    runs.append("\t")
            line = normalize_whitespace("".join(runs))
            if line:
                paragraphs.append(line)
    return paragraphs


def _extract_pptx_slide(xml_bytes: bytes, slide_num: int) -> tuple[str, str]:
    root = ET.fromstring(xml_bytes)
    title_candidates: list[str] = []
    body_lines: list[str] = []

    for elem in root.iter():
        lname = _local_name(elem.tag)
        if lname == "sp":
            ph_type = ""
            for sub in elem.iter():
                if _local_name(sub.tag) == "ph":
                    ph_type = (sub.attrib.get("type") or "").lower()
                    break
            paras = _extract_drawingml_paragraphs(elem)
            if not paras:
                continue
            if ph_type in ("title", "ctrtitle"):
                title_candidates.extend(paras)
            else:
                body_lines.extend(paras)
        elif lname == "tbl":
            for row in elem:
                if _local_name(row.tag) != "tr":
                    continue
                cells: list[str] = []
                for cell in row:
                    if _local_name(cell.tag) == "tc":
                        cell_paras = _extract_drawingml_paragraphs(cell)
                        cells.append(" ".join(cell_paras))
                if any(cells):
                    body_lines.append(" | ".join(cells))

    if title_candidates:
        slide_title = title_candidates[0]
        extra_titles = title_candidates[1:]
        content_lines = extra_titles + body_lines
    elif body_lines:
        slide_title = body_lines[0][:60]
        content_lines = body_lines
    else:
        slide_title = f"Slide {slide_num}"
        content_lines = []

    return slide_title, "\n".join(content_lines).strip()


def _find_pptx_notes_target(zf: zipfile.ZipFile, slide_num: int) -> str | None:
    rels_path = f"ppt/slides/_rels/slide{slide_num}.xml.rels"
    if rels_path in zf.namelist():
        try:
            root = ET.fromstring(zf.read(rels_path))
            for rel in root:
                rel_type = rel.attrib.get("Type", "")
                target = rel.attrib.get("Target", "")
                if "notesSlide" in rel_type or "notesSlide" in target:
                    resolved = os.path.normpath(os.path.join("ppt/slides", target)).replace("\\", "/")
                    if resolved in zf.namelist():
                        return resolved
        except Exception:
            pass
    fallback = f"ppt/notesSlides/notesSlide{slide_num}.xml"
    if fallback in zf.namelist():
        return fallback
    return None


def extract_pptx(path: Path) -> dict[str, Any]:
    warnings: list[str] = []
    sections: list[dict[str, Any]] = []
    doc_title = path.stem

    try:
        with zipfile.ZipFile(path, "r") as zf:
            slide_entries: list[tuple[int, str]] = []
            for name in zf.namelist():
                m = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", name)
                if m:
                    slide_entries.append((int(m.group(1)), name))
            slide_entries.sort(key=lambda pair: pair[0])

            for slide_num, slide_path in slide_entries:
                slide_title, slide_content = _extract_pptx_slide(zf.read(slide_path), slide_num)
                notes_text = ""
                notes_path = _find_pptx_notes_target(zf, slide_num)
                if notes_path:
                    try:
                        notes_root = ET.fromstring(zf.read(notes_path))
                        notes_paras = _extract_drawingml_paragraphs(notes_root)
                        # Filter standalone slide number if it's the last tiny digit-only paragraph
                        filtered = [p for p in notes_paras if not (p.isdigit() and int(p) == slide_num)]
                        notes_text = "\n".join(filtered).strip()
                    except Exception as exc:
                        warnings.append(f"第 {slide_num} 页讲稿备注解析失败: {exc}")

                if slide_num == 1 and slide_title and slide_title != "Slide 1":
                    doc_title = slide_title

                sec: dict[str, Any] = {
                    "index": slide_num,
                    "locator": f"slide-{slide_num}",
                    "title": slide_title,
                    "content": slide_content,
                }
                if notes_text:
                    sec["notes"] = notes_text
                sections.append(sec)

            if not slide_entries:
                warnings.append("PPTX 压缩包内未找到 `ppt/slides/slide*.xml`，请确认文件未损坏。")
    except (zipfile.BadZipFile, ET.ParseError) as exc:
        warnings.append(f"PPTX 解析失败（文件可能损坏或非标准 OOXML 格式）: {exc}")
        return {
            "title": doc_title,
            "pageCount": 0,
            "extractionMethod": "pptx_xml_error",
            "sections": [],
            "warnings": warnings,
            "metadata": {},
        }

    return {
        "title": doc_title,
        "pageCount": len(sections),
        "extractionMethod": "stdlib_zipfile_xml",
        "sections": sections,
        "warnings": warnings,
        "metadata": {"slideCount": len(sections)},
    }


def extract_ppt_legacy(path: Path) -> dict[str, Any]:
    return {
        "title": path.stem,
        "pageCount": 0,
        "extractionMethod": "unsupported_legacy_ppt",
        "sections": [],
        "warnings": [
            "检测到旧版二进制 .ppt 文件，标准库无法直接解析。"
            "请先用 PowerPoint / WPS 另存为 .pptx 或导出为 .pdf，或运行 "
            "`soffice --headless --convert-to pptx <文件路径>` 转换后再提取。"
        ],
        "metadata": {"needsConversion": True},
    }


def extract_docx(path: Path) -> dict[str, Any]:
    warnings: list[str] = []
    sections: list[dict[str, Any]] = []
    doc_title = path.stem

    try:
        with zipfile.ZipFile(path, "r") as zf:
            if "word/document.xml" not in zf.namelist():
                warnings.append("DOCX 压缩包内未找到 `word/document.xml`。")
                return {
                    "title": doc_title,
                    "pageCount": 0,
                    "extractionMethod": "docx_xml_error",
                    "sections": [],
                    "warnings": warnings,
                    "metadata": {},
                }
            root = ET.fromstring(zf.read("word/document.xml"))
            body = None
            for child in root:
                if _local_name(child.tag) == "body":
                    body = child
                    break
            if body is None:
                body = root

            current_title = doc_title
            current_lines: list[str] = []
            sec_index = 1

            def flush_section() -> None:
                nonlocal sec_index, current_lines
                content = "\n".join(current_lines).strip()
                if content or (sections == [] and current_title != doc_title):
                    sections.append(
                        {
                            "index": sec_index,
                            "locator": f"sec-{sec_index}",
                            "title": current_title,
                            "content": content,
                        }
                    )
                    sec_index += 1
                current_lines = []

            for elem in body:
                lname = _local_name(elem.tag)
                if lname == "p":
                    style_val = ""
                    runs: list[str] = []
                    for sub in elem.iter():
                        sl = _local_name(sub.tag)
                        if sl == "pStyle":
                            for k, v in sub.attrib.items():
                                if _local_name(k) == "val":
                                    style_val = v
                        elif sl == "t" and sub.text:
                            runs.append(sub.text)
                        elif sl == "br":
                            runs.append("\n")
                        elif sl == "tab":
                            runs.append("\t")
                    text = normalize_whitespace("".join(runs))
                    if not text:
                        continue
                    is_heading = bool(
                        re.search(r"^(heading\s*\d+|title|标题|subtitle)$", style_val, re.IGNORECASE)
                    )
                    if is_heading:
                        if current_lines:
                            flush_section()
                        if sec_index == 1 and not sections and doc_title == path.stem:
                            doc_title = text
                        current_title = text
                    else:
                        current_lines.append(text)
                elif lname == "tbl":
                    for row in elem:
                        if _local_name(row.tag) != "tr":
                            continue
                        cells: list[str] = []
                        for cell in row:
                            if _local_name(cell.tag) == "tc":
                                c_runs = [
                                    sub.text
                                    for sub in cell.iter()
                                    if _local_name(sub.tag) == "t" and sub.text
                                ]
                                cells.append(normalize_whitespace("".join(c_runs)))
                        if any(cells):
                            current_lines.append(" | ".join(cells))

            flush_section()
    except (zipfile.BadZipFile, ET.ParseError) as exc:
        warnings.append(f"DOCX 解析失败（文件可能损坏或非标准 OOXML 格式）: {exc}")
        return {
            "title": doc_title,
            "pageCount": 0,
            "extractionMethod": "docx_xml_error",
            "sections": [],
            "warnings": warnings,
            "metadata": {},
        }

    return {
        "title": doc_title,
        "pageCount": len(sections),
        "extractionMethod": "stdlib_zipfile_xml",
        "sections": sections,
        "warnings": warnings,
        "metadata": {"sectionCount": len(sections)},
    }


def split_markdown_sections(text: str, fallback_title: str) -> dict[str, Any]:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    sections: list[dict[str, Any]] = []
    doc_title = fallback_title
    current_title = fallback_title
    current_lines: list[str] = []
    sec_index = 1
    in_code_block = False

    def flush() -> None:
        nonlocal sec_index, current_lines
        content = "\n".join(current_lines).strip()
        if content:
            sections.append(
                {
                    "index": sec_index,
                    "locator": f"sec-{sec_index}",
                    "title": current_title,
                    "content": content,
                }
            )
            sec_index += 1
        current_lines = []

    for line in lines:
        if line.strip().startswith("```"):
            in_code_block = not in_code_block
            current_lines.append(line)
            continue
        if not in_code_block:
            m = re.match(r"^(#{1,6})\s+(.+?)\s*#*$", line)
            if m:
                flush()
                heading_text = m.group(2).strip()
                if doc_title == fallback_title and len(m.group(1)) == 1:
                    doc_title = heading_text
                current_title = heading_text
                continue
        current_lines.append(line)

    flush()
    if not sections and text.strip():
        sections.append(
            {
                "index": 1,
                "locator": "sec-1",
                "title": doc_title,
                "content": text.strip(),
            }
        )
    return {"title": doc_title, "sections": sections}


def extract_markdown(path: Path) -> dict[str, Any]:
    text, warnings = read_text_with_fallback(path)
    parsed = split_markdown_sections(text, fallback_title=path.stem)
    return {
        "title": parsed["title"],
        "pageCount": len(parsed["sections"]),
        "extractionMethod": "markdown_heading_split",
        "sections": parsed["sections"],
        "warnings": warnings,
        "metadata": {"sectionCount": len(parsed["sections"])},
    }


def extract_txt(path: Path, max_chars: int) -> dict[str, Any]:
    text, warnings = read_text_with_fallback(path)
    cleaned = normalize_whitespace(text)
    paragraphs = [p.strip() for p in cleaned.split("\n\n") if p.strip()]
    sections: list[dict[str, Any]] = []
    buf: list[str] = []
    buf_len = 0
    idx = 1
    for para in paragraphs:
        if buf and buf_len + len(para) + 2 > max_chars:
            sections.append(
                {
                    "index": idx,
                    "locator": f"part-{idx}",
                    "title": f"Part {idx}",
                    "content": "\n\n".join(buf),
                }
            )
            idx += 1
            buf = [para]
            buf_len = len(para)
        else:
            buf.append(para)
            buf_len += len(para) + 2
    if buf:
        sections.append(
            {
                "index": idx,
                "locator": f"part-{idx}",
                "title": f"Part {idx}",
                "content": "\n\n".join(buf),
            }
        )
    return {
        "title": path.stem,
        "pageCount": len(sections),
        "extractionMethod": "plain_text_split",
        "sections": sections,
        "warnings": warnings,
        "metadata": {"charCount": len(cleaned)},
    }


def get_image_dimensions(path: Path) -> tuple[int | None, int | None]:
    data = path.read_bytes()
    # PNG
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return w, h
    # GIF
    if len(data) >= 10 and data[:6] in (b"GIF87a", b"GIF89a"):
        w, h = struct.unpack("<HH", data[6:10])
        return w, h
    # BMP
    if len(data) >= 26 and data[:2] == b"BM":
        w, h = struct.unpack("<ii", data[18:26])
        return abs(w), abs(h)
    # WEBP
    if len(data) >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8X" and len(data) >= 30:
            w = 1 + int.from_bytes(data[24:27], "little")
            h = 1 + int.from_bytes(data[27:30], "little")
            return w, h
        if chunk == b"VP8 " and len(data) >= 30:
            w, h = struct.unpack("<HH", data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if chunk == b"VP8L" and len(data) >= 25:
            bits = struct.unpack("<I", data[21:25])[0]
            w = (bits & 0x3FFF) + 1
            h = ((bits >> 14) & 0x3FFF) + 1
            return w, h
    # JPEG
    if len(data) >= 4 and data[:2] == b"\xff\xd8":
        i = 2
        while i + 4 <= len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            while i < len(data) and data[i] == 0xFF:
                i += 1
            if i >= len(data):
                break
            marker = data[i]
            i += 1
            if marker in (0xD8, 0xD9) or (0xD0 <= marker <= 0xD7):
                continue
            if i + 2 > len(data):
                break
            seg_len = struct.unpack(">H", data[i : i + 2])[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if i + 7 <= len(data):
                    h, w = struct.unpack(">HH", data[i + 3 : i + 7])
                    return w, h
                break
            i += seg_len
    return None, None


def extract_image(path: Path) -> dict[str, Any]:
    w, h = get_image_dimensions(path)
    dim_str = f"{w}x{h}" if w and h else "未知尺寸"
    return {
        "title": path.stem,
        "pageCount": 1,
        "extractionMethod": "image_metadata_index",
        "sections": [],
        "warnings": [
            f"图片材料（{dim_str}）无法纯文本提取，请使用多模态读图能力直接查看该图片并提取公式/题干/图示要点。"
        ],
        "metadata": {
            "width": w,
            "height": h,
            "needsMultimodalVision": True,
        },
    }


def collect_input_files(raw_inputs: list[str], recursive: bool) -> tuple[list[Path], list[str]]:
    files: list[Path] = []
    warnings: list[str] = []
    seen: set[Path] = set()

    for raw in raw_inputs:
        p = Path(raw).expanduser()
        if not p.exists():
            warnings.append(f"输入路径不存在，已跳过: {raw}")
            continue
        if p.is_file():
            resolved = p.resolve()
            if resolved not in seen:
                seen.add(resolved)
                files.append(resolved)
        elif p.is_dir():
            iterator = p.rglob("*") if recursive else p.glob("*")
            for child in sorted(iterator):
                if not child.is_file():
                    continue
                if any(part.startswith(".") for part in child.relative_to(p).parts):
                    continue
                if child.suffix.lower() not in SUPPORTED_EXT_TO_FORMAT:
                    continue
                resolved = child.resolve()
                if resolved not in seen:
                    seen.add(resolved)
                    files.append(resolved)

    files.sort(
        key=lambda f: (
            FORMAT_PRIORITY.get(SUPPORTED_EXT_TO_FORMAT.get(f.suffix.lower(), "other"), 99),
            str(f).lower(),
        )
    )
    return files, warnings


def process_file(path: Path, mat_id: str, max_chars: int) -> dict[str, Any]:
    fmt = SUPPORTED_EXT_TO_FORMAT.get(path.suffix.lower(), "other")
    file_size = path.stat().st_size

    if fmt == "pdf":
        res = extract_pdf(path)
    elif fmt == "pptx":
        res = extract_pptx(path)
    elif fmt == "ppt":
        res = extract_ppt_legacy(path)
    elif fmt == "docx":
        res = extract_docx(path)
    elif fmt == "md":
        res = extract_markdown(path)
    elif fmt == "txt":
        res = extract_txt(path, max_chars=max_chars)
    elif fmt == "image":
        res = extract_image(path)
    else:
        res = {
            "title": path.stem,
            "pageCount": 0,
            "extractionMethod": "unsupported_format",
            "sections": [],
            "warnings": [f"未识别的文件扩展名 `{path.suffix}`，请转换为 PDF/PPTX/MD/TXT 后重新提取。"],
            "metadata": {},
        }

    sections = res["sections"]
    chunks = build_chunks(sections, max_chars=max_chars, mat_id=mat_id)
    fallback_note = res["warnings"][0] if res["warnings"] else f"{fmt.upper()} 材料（共 {res['pageCount']} 页/节）"
    summary = make_summary(sections, fallback_note=fallback_note)

    return {
        "id": mat_id,
        "path": path.as_posix(),
        "format": fmt,
        "title": res["title"],
        "pageCount": int(res["pageCount"]),
        "fileSizeBytes": file_size,
        "extractionMethod": res["extractionMethod"],
        "summary": summary,
        "sections": sections,
        "chunks": chunks,
        "warnings": res["warnings"],
        "metadata": res.get("metadata", {}),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Extract multi-format learning materials (PDF/PPTX/DOCX/MD/TXT/Images) for whk-dag-tutor."
    )
    parser.add_argument("inputs", nargs="+", help="One or more file or directory paths.")
    parser.add_argument("-o", "--out", help="Write structured JSON output to this file path instead of stdout.")
    parser.add_argument(
        "--max-chars",
        type=int,
        default=4000,
        help="Maximum characters per text chunk (default: 4000).",
    )
    parser.add_argument(
        "--no-recursive",
        action="store_true",
        help="Do not recurse into subdirectories when a directory path is given.",
    )
    args = parser.parse_args(argv)

    files, global_warnings = collect_input_files(args.inputs, recursive=not args.no_recursive)
    items: list[dict[str, Any]] = []
    by_format: dict[str, int] = {}
    total_warnings = len(global_warnings)

    for idx, fpath in enumerate(files, start=1):
        mat_id = f"mat_{idx:02d}"
        item = process_file(fpath, mat_id=mat_id, max_chars=max(500, args.max_chars))
        items.append(item)
        by_format[item["format"]] = by_format.get(item["format"], 0) + 1
        total_warnings += len(item["warnings"])

    materials_for_dag = [
        {
            "id": item["id"],
            "path": item["path"],
            "format": item["format"],
            "title": item["title"],
            "pageCount": item["pageCount"],
            "summary": item["summary"],
        }
        for item in items
    ]

    payload = {
        "generatedAt": utc_now_iso(),
        "tool": "whk-dag-tutor/extract_materials.py",
        "inputPaths": args.inputs,
        "summary": {
            "totalFiles": len(items),
            "byFormat": by_format,
            "totalWarnings": total_warnings,
        },
        "warnings": global_warnings,
        "materials": materials_for_dag,
        "items": items,
    }

    output_json = json.dumps(payload, ensure_ascii=False, indent=2)
    if args.out:
        out_path = Path(args.out).expanduser()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output_json + "\n", encoding="utf-8")
    else:
        sys.stdout.write(output_json + "\n")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

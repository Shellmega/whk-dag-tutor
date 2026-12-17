#!/usr/bin/env python3
"""Render a WHK-DAG practice round into two separate zxxk.com-style A4 PDFs:
1. <roundId>_questions.pdf  (试题卷：纯净黑白纸质考卷风格，严格不含答案与解析)
2. <roundId>_solutions.pdf  (解析卷：经典教辅参考答案速查与逐题名师解析)

Primary engine: local Microsoft Edge / Google Chrome headless `--print-to-pdf`
(with Windows native SimSun + SimHei + Times New Roman, plus PyMuPDF footer stamping).
Fallback engine: PyMuPDF (`pymupdf.Story` with built-in CJK font).
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SECTION_ORDER = [
    ("single_choice", "单项选择题"),
    ("multi_choice", "多项选择题"),
    ("fill_blank", "填空题"),
    ("subjective", "解答题"),
]

CN_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]

TYPE_LABEL = {
    "single_choice": "单选题",
    "multi_choice": "多选题",
    "fill_blank": "填空题",
    "short_answer": "简答题",
    "calculation": "计算题",
    "proof": "证明题",
}

DEFAULT_SCORE_BY_TYPE = {
    "single_choice": 5,
    "multi_choice": 6,
    "fill_blank": 5,
    "short_answer": 10,
    "calculation": 12,
    "proof": 12,
}

# Unicode subscript / superscript normalization maps
_UNICODE_SUB_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", "0123456789+-=()")
_UNICODE_SUP_MAP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾", "0123456789+-=()")

# Common lightweight LaTeX symbol replacements inside $...$
_LATEX_SYMBOLS = [
    (r"\\omega", "ω"),
    (r"\\Omega", "Ω"),
    (r"\\pi", "π"),
    (r"\\varphi", "φ"),
    (r"\\phi", "φ"),
    (r"\\theta", "θ"),
    (r"\\Theta", "Θ"),
    (r"\\Delta", "Δ"),
    (r"\\delta", "δ"),
    (r"\\alpha", "α"),
    (r"\\beta", "β"),
    (r"\\gamma", "γ"),
    (r"\\lambda", "λ"),
    (r"\\mu", "μ"),
    (r"\\nu", "ν"),
    (r"\\tau", "τ"),
    (r"\\rho", "ρ"),
    (r"\\sigma", "σ"),
    (r"\\times", "×"),
    (r"\\cdot", "·"),
    (r"\\pm", "±"),
    (r"\\mp", "∓"),
    (r"\\le", "≤"),
    (r"\\ge", "≥"),
    (r"\\ne", "≠"),
    (r"\\approx", "≈"),
    (r"\\propto", "∝"),
    (r"\\infty", "∞"),
    (r"\\to", "→"),
    (r"\\rightarrow", "→"),
]

# Units and Roman keywords that should NOT be italicized as single-letter variables
_UNIT_OR_ROMAN = {"m", "s", "g", "J", "N", "W", "V", "K", "C", "H", "L", "d", "e"}


def esc(text: Any) -> str:
    return html.escape(str("" if text is None else text), quote=True)


def _convert_latex_inline(match: re.Match[str]) -> str:
    inner = match.group(1)
    # Handle \sqrt{...}
    inner = re.sub(r"\\sqrt\{([^{}]+)\}", r"√(\1)", inner)
    # Handle \frac{a}{b}
    inner = re.sub(r"\\frac\{([^{}]+)\}\{([^{}]+)\}", r"(\1)/(\2)", inner)
    for pat, repl in _LATEX_SYMBOLS:
        inner = re.sub(pat + r"(?![A-Za-z])", repl, inner)
    return inner


def _italicize_var(base: str) -> str:
    """Wrap single ASCII math variable letter in italic span; keep Greek/digits/Roman upright."""
    if len(base) == 1 and base.isascii() and base.isalpha() and base != "d":
        return f'<i class="mv">{base}</i>'
    return base


def format_math_html(text: Any, *, render_blanks: bool = False) -> str:
    """Safely escape text and format common physics/math notation into clean print HTML.

    Handles:
    - Inline $...$ expressions (lightweight LaTeX symbol normalization)
    - Multi-part subscripts like E_k_avg, E_k_max -> <i>E</i><sub>k,avg</sub>
    - Braced & plain subscripts: v_m, E_p, x_0, T_1, x_{12}, Δφ_等效
    - Braced & plain superscripts: x^2, dt^2, 10^{-3}, m/s^2, e^(-βt)
    - Unicode subscripts/superscripts (x₀, x₁, d²x/dt², m/s²) unified to Times <sub>/<sup>
    - Optional fill-in-the-blank underscores (______) rendered as crisp print rules
    """
    raw = str("" if text is None else text).replace("\r\n", "\n").replace("\r", "\n")

    # 1. Strip & normalize inline $...$ before HTML escaping (non-greedy, single-line)
    raw = re.sub(r"\$([^$\n]+?)\$", _convert_latex_inline, raw)

    # 2. Escape HTML first so <, >, &, quotes are 100% safe
    s = html.escape(raw, quote=True)

    # 3. Protect fill-in-the-blank runs (3+ underscores) with placeholders
    blank_token = "\x00BLANK\x00"
    if render_blanks:
        s = re.sub(r"_{3,}", blank_token, s)
    else:
        s = re.sub(r"_{3,}", "\x00RAWBLANK\x00", s)

    # 4. Normalize compound double-underscore subscripts such as E_k_avg, E_k_max
    def _repl_double_sub(m: re.Match[str]) -> str:
        base, sub1, sub2 = m.group(1), m.group(2), m.group(3)
        return f"{_italicize_var(base)}<sub>{sub1},{sub2}</sub>"

    s = re.sub(
        r"(?<![A-Za-z_])([A-Za-zΑ-Ωα-ωΔ])_([A-Za-z0-9]{1,3})_([A-Za-z0-9]{1,5})\b",
        _repl_double_sub,
        s,
    )

    # 5. Normalize braced subscripts: x_{12}, Δφ_{等效}, 2v_{m}
    def _repl_braced_sub(m: re.Match[str]) -> str:
        base, sub = m.group(1), m.group(2)
        return f"{_italicize_var(base)}<sub>{sub}</sub>"

    s = re.sub(
        r"(?:(?<![A-Za-z_])|(?<=\bd))([A-Za-zΑ-Ωα-ωΔ])_\{([^{}]+)\}",
        _repl_braced_sub,
        s,
    )

    # 6. Normalize plain subscripts: v_m, 2v_m, dE_p/dx, x_0, T_1, ω_0, Δφ_等效
    def _repl_plain_sub(m: re.Match[str]) -> str:
        base, sub = m.group(1), m.group(2)
        return f"{_italicize_var(base)}<sub>{sub}</sub>"

    s = re.sub(
        r"(?:(?<![A-Za-z_])|(?<=\bd))([A-Za-zΑ-Ωα-ωΔ])_([A-Za-z0-9\u4e00-\u9fff]{1,4})(?![A-Za-z0-9_])",
        _repl_plain_sub,
        s,
    )

    # 7. Normalize Unicode subscripts attached to a base symbol (e.g., x₀, x₁, v₀, t₁, θ₁)
    def _repl_uni_sub(m: re.Match[str]) -> str:
        base = m.group(1)
        sub = m.group(2).translate(_UNICODE_SUB_MAP)
        return f"{_italicize_var(base)}<sub>{sub}</sub>"

    s = re.sub(r"([A-Za-zΑ-Ωα-ωΔ])([₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎]+)", _repl_uni_sub, s)

    # 8. Normalize braced superscripts: 10^{-3}, x^{2n}
    s = re.sub(
        r"([A-Za-z0-9\)）\]Α-Ωα-ω>])\^\{([^{}]+)\}",
        r"\1<sup>\2</sup>",
        s,
    )

    # 9. Normalize parenthesized or simple superscripts: e^(-βt), x^2, dt^2, m/s^2, ω^2
    s = re.sub(
        r"([A-Za-z0-9\)）\]Α-Ωα-ω>])\^\(([^()]+)\)",
        r"\1<sup>\2</sup>",
        s,
    )
    s = re.sub(
        r"([A-Za-z0-9\)）\]Α-Ωα-ω>])\^(-?[A-Za-z0-9]+)",
        r"\1<sup>\2</sup>",
        s,
    )

    # 10. Normalize Unicode superscripts (e.g., d²x/dt², ω², kx³, m/s², π², sin², A²)
    def _repl_uni_sup(m: re.Match[str]) -> str:
        sup = m.group(1).translate(_UNICODE_SUP_MAP)
        return f"<sup>{sup}</sup>"

    s = re.sub(r"([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾]+)", _repl_uni_sup, s)

    # 11. Italicize standalone single-letter math variables in clear math contexts
    #     e.g. x(t), v(t), a(t), F = -kx, T = 0.5, k、m, (1/2)kA^2
    #     Avoid touching HTML tags, units after numbers, or option prefixes (A., B., C., D.)
    parts = re.split(r"(<[^>]+>)", s)
    for idx in range(0, len(parts), 2):
        seg = parts[idx]
        if not seg:
            continue
        # x(t), v(t), a(t), x(0), v(0)
        seg = re.sub(
            r"(?<![A-Za-z0-9])([xvafAFxXyY])\((t|0)\)",
            r'<i class="mv">\1</i>(<i class="mv">\2</i>)',
            seg,
        )
        # Fix (0) back to upright 0
        seg = seg.replace('(<i class="mv">0</i>)', "(0)")
        # d<sup>2</sup>x/dt<sup>2</sup> patterns handled across tags; handle plain dx/dt
        seg = re.sub(
            r"\bd([xyθφ])/d([tx])\b",
            r'd<i class="mv">\1</i>/d<i class="mv">\2</i>',
            seg,
        )
        parts[idx] = seg
    s = "".join(parts)

    # 12. Restore blank lines and newlines
    if render_blanks:
        s = s.replace(blank_token, '<span class="fill-blank">&nbsp;</span>')
    else:
        s = s.replace("\x00RAWBLANK\x00", "________")

    return s.replace("\n", "<br/>")


def bucket_question_type(qtype: str | None) -> str:
    if qtype in ("single_choice", "multi_choice", "fill_blank"):
        return qtype
    return "subjective"


def infer_score(ex: dict[str, Any]) -> float:
    raw = ex.get("score")
    if isinstance(raw, (int, float)) and raw >= 0:
        return float(raw)
    qtype = ex.get("questionType") or "calculation"
    return float(DEFAULT_SCORE_BY_TYPE.get(qtype, 10))


def format_score(val: float) -> str:
    return str(int(val)) if val == int(val) else f"{val:.1f}"


def visual_length(text: str) -> int:
    """Estimate half-width character count for smart option column layout."""
    total = 0
    for ch in str(text):
        total += 2 if ord(ch) > 127 else 1
    return total


def group_exercises(exercises: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, list[dict[str, Any]]] = {key: [] for key, _ in SECTION_ORDER}
    for ex in exercises:
        buckets[bucket_question_type(ex.get("questionType"))].append(ex)

    sections: list[dict[str, Any]] = []
    global_no = 1
    sec_idx = 0
    for key, label in SECTION_ORDER:
        items = buckets[key]
        if not items:
            continue
        cn_num = CN_NUMERALS[sec_idx] if sec_idx < len(CN_NUMERALS) else str(sec_idx + 1)
        sec_idx += 1
        numbered_items = []
        scores: list[float] = []
        for item in items:
            sc = infer_score(item)
            scores.append(sc)
            numbered_items.append({"no": global_no, "score": sc, "exercise": item})
            global_no += 1

        sec_score = sum(scores)
        uniform_score = scores[0] if len(set(scores)) == 1 else None
        sections.append(
            {
                "key": key,
                "heading": f"{cn_num}、{label}",
                "label": label,
                "count": len(items),
                "totalScore": sec_score,
                "uniformScore": uniform_score,
                "items": numbered_items,
            }
        )
    return sections


def build_section_guide(sec: dict[str, Any]) -> str:
    """Build authentic Chinese exam paper section instructions (zxxk / Gaokao style)."""
    key = sec["key"]
    count = sec["count"]
    total = format_score(sec["totalScore"])
    u = sec["uniformScore"]
    per_str = f"，每小题{format_score(u)}分" if u is not None else ""

    if key == "single_choice":
        return (
            f"{sec['heading']}：本题共{count}小题{per_str}，共{total}分。"
            "在每小题给出的四个选项中，只有一项是符合题目要求的。"
        )
    if key == "multi_choice":
        full_pt = f"{format_score(u)}分" if u is not None else "满分"
        return (
            f"{sec['heading']}：本题共{count}小题{per_str}，共{total}分。"
            f"全部选对的得{full_pt}，部分选对的得部分分，有选错的得0分。"
        )
    if key == "fill_blank":
        return f"{sec['heading']}：本题共{count}小题{per_str}，共{total}分。"
    return (
        f"{sec['heading']}：本题共{count}小题，共{total}分。"
        "解答应写出文字说明、证明过程或演算步骤。"
    )


def build_common_css(for_pymupdf: bool = False) -> str:
    font_body = (
        'china-ss, "Times New Roman", "SimSun", serif'
        if for_pymupdf
        else '"Times New Roman", "SimSun", "宋体", serif'
    )
    font_head = (
        'china-ss, "SimHei", sans-serif'
        if for_pymupdf
        else '"SimHei", "黑体", "Microsoft YaHei", sans-serif'
    )
    page_rule = (
        ""
        if for_pymupdf
        else """
    @page {
      size: A4 portrait;
      margin: 18mm 18mm 20mm 18mm;
    }
    """
    )

    return f"""
    {page_rule}
    * {{
      box-sizing: border-box;
    }}
    body {{
      font-family: {font_body};
      font-size: 10.5pt;
      line-height: 1.65;
      color: #111111;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }}
    i.mv {{
      font-family: "Times New Roman", Times, serif;
      font-style: italic;
    }}
    sub, sup {{
      font-family: "Times New Roman", "SimSun", serif;
      font-size: 72%;
      line-height: 0;
      position: relative;
      vertical-align: baseline;
    }}
    sup {{
      top: -0.42em;
    }}
    sub {{
      bottom: -0.22em;
    }}

    /* ---- Exam Paper Header ---- */
    .paper-header {{
      text-align: center;
      margin-bottom: 10pt;
    }}
    .paper-title {{
      font-family: {font_head};
      font-size: 16pt;
      font-weight: bold;
      letter-spacing: 0.8pt;
      color: #111111;
      margin: 0 0 5pt 0;
    }}
    .paper-meta-line {{
      font-size: 10pt;
      color: #222222;
      margin: 0 0 8pt 0;
    }}
    .header-rule {{
      border: 0;
      border-top: 1pt solid #111111;
      margin: 0 0 7pt 0;
    }}
    .student-info {{
      text-align: center;
      font-size: 10pt;
      color: #111111;
      margin: 0 0 12pt 0;
    }}

    /* ---- Section Heading ---- */
    .section-guide {{
      font-family: {font_head};
      font-size: 10.5pt;
      font-weight: bold;
      color: #111111;
      margin: 13pt 0 7pt 0;
      line-height: 1.55;
      break-after: avoid;
      page-break-after: avoid;
    }}

    /* ---- Question Block ---- */
    .q-block {{
      margin: 0 0 10pt 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }}
    .q-stem {{
      margin: 0 0 4pt 0;
      text-align: justify;
      text-justify: inter-ideograph;
    }}
    .q-no {{
      font-weight: normal;
    }}
    .q-score {{
      font-weight: normal;
    }}
    .fill-blank {{
      display: inline-block;
      min-width: 44pt;
      border-bottom: 0.75pt solid #111111;
      line-height: 1;
      margin: 0 2pt;
    }}

    /* ---- Options ---- */
    .options-grid {{
      width: 100%;
      border-collapse: collapse;
      margin: 2pt 0 2pt 0;
      padding-left: 16pt;
    }}
    .options-grid td {{
      padding: 1.8pt 8pt 1.8pt 16pt;
      vertical-align: top;
      font-size: 10.2pt;
      line-height: 1.55;
    }}
    .option-list {{
      margin: 2pt 0 2pt 16pt;
    }}
    .option-row {{
      margin: 1.8pt 0;
      padding-left: 16pt;
      text-indent: -16pt;
      font-size: 10.2pt;
      line-height: 1.55;
    }}

    /* ---- Subjective Answer Blank Space (Clean, no dashed box) ---- */
    .subjective-space {{
      height: 112pt;
    }}

    /* ---- Solutions Paper ---- */
    .sol-section-title {{
      font-family: {font_head};
      font-size: 11pt;
      font-weight: bold;
      color: #111111;
      margin: 14pt 0 6pt 0;
      padding-bottom: 2pt;
      border-bottom: 0.75pt solid #111111;
      break-after: avoid;
      page-break-after: avoid;
    }}
    .quick-table {{
      width: 100%;
      border-collapse: collapse;
      margin: 6pt 0 12pt 0;
      font-size: 9.5pt;
      line-height: 1.45;
    }}
    .quick-table th, .quick-table td {{
      border: 0.5pt solid #777777;
      padding: 4pt 6pt;
      vertical-align: middle;
    }}
    .quick-table thead th {{
      background-color: #f3f3f3;
      font-family: {font_head};
      font-weight: bold;
      color: #111111;
      text-align: center;
      white-space: nowrap;
      border-top: 1pt solid #111111;
      border-bottom: 0.8pt solid #111111;
    }}
    .quick-table tbody tr:last-child td {{
      border-bottom: 1pt solid #111111;
    }}
    .col-nowrap {{
      white-space: nowrap;
      text-align: center;
    }}
    .col-ans {{
      font-weight: bold;
      color: #111111;
    }}
    .col-topic {{
      color: #333333;
      font-size: 9pt;
    }}

    .sol-item {{
      margin: 0 0 11pt 0;
      padding: 0 0 9pt 0;
      border-bottom: 0.5pt solid #d8d8d8;
      break-inside: avoid;
      page-break-inside: avoid;
    }}
    .sol-item.sol-long {{
      break-inside: auto;
      page-break-inside: auto;
    }}
    .sol-item:last-child {{
      border-bottom: none;
    }}
    .sol-head {{
      margin: 0 0 3pt 0;
      line-height: 1.55;
      break-after: avoid;
      page-break-after: avoid;
    }}
    .sol-no {{
      font-weight: bold;
      color: #111111;
    }}
    .sol-tag {{
      font-family: {font_head};
      font-weight: bold;
      color: #111111;
    }}
    .sol-ans-val {{
      font-weight: bold;
      color: #111111;
    }}
    .sol-topic-inline {{
      font-size: 9pt;
      color: #555555;
      margin-left: 10pt;
    }}
    .sol-topic-line {{
      font-size: 9pt;
      color: #555555;
      margin: 0 0 3pt 0;
      break-after: avoid;
      page-break-after: avoid;
    }}
    .sol-para {{
      margin: 2.5pt 0;
      text-align: justify;
      text-justify: inter-ideograph;
      line-height: 1.62;
    }}
    .sol-note {{
      margin: 3pt 0 0 0;
      color: #222222;
      font-size: 9.8pt;
      line-height: 1.58;
      text-align: justify;
      text-justify: inter-ideograph;
    }}
    """


def render_options_html(options: list[Any]) -> str:
    clean_opts = [str(o).strip() for o in options if str(o).strip()]
    if not clean_opts:
        return ""
    max_w = max(visual_length(o) for o in clean_opts)

    if len(clean_opts) == 4 and max_w <= 16:
        cells = "".join(
            f'<td style="width:25%;">{format_math_html(o)}</td>' for o in clean_opts
        )
        return f'<table class="options-grid"><tr>{cells}</tr></table>'

    if len(clean_opts) <= 4 and max_w <= 36:
        rows = []
        for i in range(0, len(clean_opts), 2):
            left = format_math_html(clean_opts[i])
            right = format_math_html(clean_opts[i + 1]) if i + 1 < len(clean_opts) else ""
            rows.append(
                f'<tr><td style="width:50%;">{left}</td><td style="width:50%;">{right}</td></tr>'
            )
        return f'<table class="options-grid">{"".join(rows)}</table>'

    rows = [f'<div class="option-row">{format_math_html(o)}</div>' for o in clean_opts]
    return f'<div class="option-list">{"".join(rows)}</div>'


def build_questions_html(
    round_data: dict[str, Any],
    sections: list[dict[str, Any]],
    meta: dict[str, Any],
    *,
    for_pymupdf: bool = False,
) -> str:
    body_parts = [
        f"""
        <div class="paper-header">
          <div class="paper-title">{esc(meta['title'])}</div>
          <div class="paper-meta-line">（考试时间：{meta['suggestedMinutes']}分钟　　满分：{format_score(meta['totalScore'])}分）</div>
          <hr class="header-rule" />
          <div class="student-info">姓名：______________　　班级：______________　　得分：________</div>
        </div>
        """
    ]

    for sec in sections:
        body_parts.append(f'<div class="section-guide">{esc(build_section_guide(sec))}</div>')
        show_item_score = sec["key"] == "subjective" or sec["uniformScore"] is None

        for entry in sec["items"]:
            ex = entry["exercise"]
            no = entry["no"]
            sc_str = f"（{format_score(entry['score'])}分）" if show_item_score else ""
            prompt_html = format_math_html(
                ex.get("prompt", ""),
                render_blanks=(sec["key"] == "fill_blank"),
            )

            q_parts = [
                '<div class="q-block">',
                f'<div class="q-stem"><span class="q-no">{no}．</span>'
                f'<span class="q-score">{sc_str}</span>{prompt_html}</div>',
            ]

            options = ex.get("options") or []
            if isinstance(options, list) and len(options) > 0:
                q_parts.append(render_options_html(options))
            elif sec["key"] == "subjective":
                q_parts.append('<div class="subjective-space"></div>')

            q_parts.append("</div>")
            body_parts.append("".join(q_parts))

    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>{esc(meta['title'])}</title>
  <style>{build_common_css(for_pymupdf=for_pymupdf)}</style>
</head>
<body>
  {''.join(body_parts)}
</body>
</html>"""


def _format_solution_body(raw_solution: str) -> str:
    """Format multi-line solution text cleanly while keeping paragraph rhythm."""
    text = str(raw_solution or "").strip()
    if not text:
        return ""
    lines = [ln.rstrip() for ln in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    # Collapse excess blank lines into at most one break
    cleaned: list[str] = []
    for ln in lines:
        if not ln.strip():
            if cleaned and cleaned[-1] != "":
                cleaned.append("")
        else:
            # Preserve leading indentation lightly as em-space
            stripped = ln.lstrip()
            indent = "　" if len(ln) - len(stripped) >= 2 else ""
            cleaned.append(indent + stripped)
    return "<br/>".join(format_math_html(ln) if ln else "" for ln in cleaned)


def build_solutions_html(
    round_data: dict[str, Any],
    sections: list[dict[str, Any]],
    meta: dict[str, Any],
    node_title_map: dict[str, str],
    *,
    for_pymupdf: bool = False,
) -> str:
    quick_rows = []
    for sec in sections:
        for entry in sec["items"]:
            ex = entry["exercise"]
            no = entry["no"]
            qtype_str = TYPE_LABEL.get(ex.get("questionType") or "", sec["label"])
            # Show only human-readable knowledge point titles, never internal node IDs
            topic_titles = [
                node_title_map.get(nid, "")
                for nid in (ex.get("nodeIds") or [])
                if node_title_map.get(nid)
            ]
            nodes_str = "、".join(topic_titles) if topic_titles else "综合考查"

            ans_raw = str(ex.get("answer", "")).strip()
            if sec["key"] == "subjective" and len(ans_raw) > 36:
                ans_cell = "见下方参考解析"
            else:
                ans_cell = format_math_html(ans_raw)

            quick_rows.append(
                f"""
                <tr>
                  <td class="col-nowrap">第{no}题</td>
                  <td class="col-nowrap">{esc(qtype_str)}</td>
                  <td class="col-ans">{ans_cell}</td>
                  <td class="col-topic">{esc(nodes_str)}</td>
                  <td class="col-nowrap">{format_score(entry['score'])}分</td>
                </tr>
                """
            )

    body_parts = [
        f"""
        <div class="paper-header">
          <div class="paper-title">{esc(meta['title'])} 参考答案与解析</div>
          <hr class="header-rule" />
        </div>
        <div class="sol-section-title">参考答案速查</div>
        <table class="quick-table">
          <thead>
            <tr>
              <th style="width:10%;">题号</th>
              <th style="width:11%;">题型</th>
              <th style="width:34%;">参考答案</th>
              <th style="width:37%;">考查要点</th>
              <th style="width:8%;">分值</th>
            </tr>
          </thead>
          <tbody>
            {''.join(quick_rows)}
          </tbody>
        </table>
        """
    ]

    for sec in sections:
        body_parts.append(f'<div class="sol-section-title">{esc(sec["heading"])}</div>')
        for entry in sec["items"]:
            ex = entry["exercise"]
            no = entry["no"]
            topic_titles = [
                node_title_map.get(nid, "")
                for nid in (ex.get("nodeIds") or [])
                if node_title_map.get(nid)
            ]
            topic_str = "、".join(topic_titles)
            ans_raw = str(ex.get("answer", "")).strip()
            approach = str(ex.get("approach") or "").strip()
            solution = str(ex.get("solution") or "").strip()
            techniques = [str(t).strip() for t in (ex.get("techniques") or []) if str(t).strip()]
            pitfalls = [str(p).strip() for p in (ex.get("pitfalls") or []) if str(p).strip()]

            # Only very long subjective solutions break naturally across pages
            is_long = sec["key"] == "subjective" and len(solution) > 650
            item_cls = "sol-item sol-long" if is_long else "sol-item"

            rows = [f'<div class="{item_cls}">']
            if sec["key"] == "subjective":
                rows.append(
                    f'<div class="sol-head"><span class="sol-no">{no}．</span>'
                    f'<span class="sol-tag">【参考答案】</span>'
                    f'（{format_score(entry["score"])}分）'
                    + (
                        f'<span class="sol-topic-inline">考点：{esc(topic_str)}</span>'
                        if topic_str
                        else ""
                    )
                    + "</div>"
                )
                if ans_raw:
                    rows.append(
                        f'<div class="sol-para"><span class="sol-tag">【要点】</span>'
                        f'{format_math_html(ans_raw)}</div>'
                    )
            else:
                rows.append(
                    f'<div class="sol-head"><span class="sol-no">{no}．</span>'
                    f'<span class="sol-tag">【答案】</span>'
                    f'<span class="sol-ans-val">{format_math_html(ans_raw)}</span>'
                    + (
                        f'<span class="sol-topic-inline">考点：{esc(topic_str)}</span>'
                        if topic_str
                        else ""
                    )
                    + "</div>"
                )

            if approach:
                rows.append(
                    f'<div class="sol-para"><span class="sol-tag">【思路】</span>'
                    f'{format_math_html(approach)}</div>'
                )

            if solution:
                rows.append(
                    f'<div class="sol-para"><span class="sol-tag">【解析】</span>'
                    f'{_format_solution_body(solution)}</div>'
                )

            # Combine techniques & pitfalls into a crisp, teacher-style 【点睛】 note
            note_segments: list[str] = []
            if techniques:
                note_segments.append("；".join(techniques) + "。")
            if pitfalls:
                note_segments.append("易错提醒：" + "；".join(pitfalls) + "。")
            if note_segments:
                rows.append(
                    f'<div class="sol-note"><span class="sol-tag">【点睛】</span>'
                    f'{format_math_html(" ".join(note_segments))}</div>'
                )

            rows.append("</div>")
            body_parts.append("".join(rows))

    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>{esc(meta['title'])} 参考答案与解析</title>
  <style>{build_common_css(for_pymupdf=for_pymupdf)}</style>
</head>
<body>
  {''.join(body_parts)}
</body>
</html>"""


def _find_cjk_fontfile() -> str | None:
    """Locate a compact local Windows/Linux serif CJK font for footer stamping."""
    candidates = [
        r"C:\Windows\Fonts\simsun.ttc",
        r"C:\Windows\Fonts\simsunb.ttf",
        r"C:\Windows\Fonts\msyh.ttc",
        "/usr/share/fonts/truetype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/System/Library/Fonts/Songti.ttc",
    ]
    for p in candidates:
        if os.path.isfile(p):
            return p
    return None


def stamp_footer_page_numbers(pdf_path: Path) -> int:
    """Stamp centered Chinese footer `第 X 页（共 Y 页）` onto each page via PyMuPDF."""
    try:
        import pymupdf  # type: ignore
    except Exception:
        # Fallback page count estimation without PyMuPDF
        data = pdf_path.read_bytes()
        return max(1, len(re.findall(rb"/Type\s*/Page\b", data)))

    tmp_out = pdf_path.with_suffix(".stamped.pdf")
    doc = pymupdf.open(str(pdf_path))
    total_pages = len(doc)
    fontfile = _find_cjk_fontfile()

    for idx, page in enumerate(doc):
        rect = page.rect
        footer_text = f"第 {idx + 1} 页（共 {total_pages} 页）"
        fontsize = 9.0
        box = pymupdf.Rect(0, rect.height - 38, rect.width, rect.height - 16)
        if fontfile:
            page.insert_textbox(
                box,
                footer_text,
                fontname="whk-footer",
                fontfile=fontfile,
                fontsize=fontsize,
                color=(0.25, 0.25, 0.25),
                align=pymupdf.TEXT_ALIGN_CENTER,
            )
        else:
            page.insert_textbox(
                box,
                footer_text,
                fontname="china-ss",
                fontsize=fontsize,
                color=(0.25, 0.25, 0.25),
                align=pymupdf.TEXT_ALIGN_CENTER,
            )

    try:
        doc.subset_fonts()
    except Exception:
        pass

    doc.save(str(tmp_out), garbage=4, deflate=True)
    doc.close()
    tmp_out.replace(pdf_path)
    return total_pages


def find_chromium_binary() -> str | None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        shutil.which("msedge"),
        shutil.which("chrome"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return None


def render_html_to_pdf_browser(html_str: str, out_path: Path, browser_bin: str) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="whk-pdf-") as tmpdir:
        html_file = Path(tmpdir) / "paper.html"
        profile_dir = Path(tmpdir) / "profile"
        html_file.write_text(html_str, encoding="utf-8")
        cmd = [
            browser_bin,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-extensions",
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            f"--user-data-dir={profile_dir}",
            "--no-pdf-header-footer",
            f"--print-to-pdf={out_path.resolve()}",
            html_file.resolve().as_uri(),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if proc.returncode != 0 or not out_path.is_file():
            raise RuntimeError(f"Headless browser PDF 渲染失败：{proc.stderr or proc.stdout}")
    return stamp_footer_page_numbers(out_path)


def render_html_to_pdf_pymupdf(html_str: str, out_path: Path) -> int:
    import pymupdf  # type: ignore

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".tmp.pdf")

    story = pymupdf.Story(html=html_str)
    writer = pymupdf.DocumentWriter(str(tmp_path))
    mediabox = pymupdf.paper_rect("a4")
    # Margins: ~18mm left/right/top (51pt), ~20mm bottom (57pt)
    where = mediabox + (51, 51, -51, -57)
    more = 1
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()
    del writer
    del story

    tmp_path.replace(out_path)
    return stamp_footer_page_numbers(out_path)


def render_round_pdfs(
    round_data: dict[str, Any],
    dag_data: dict[str, Any] | None,
    questions_out: Path,
    solutions_out: Path,
) -> dict[str, Any]:
    exercises = round_data.get("exercises")
    if not isinstance(exercises, list) or len(exercises) == 0:
        raise ValueError("round.json 中 exercises 必须是非空数组。")

    paper_meta = round_data.get("paperMeta") if isinstance(round_data.get("paperMeta"), dict) else {}
    dag_title = (dag_data or {}).get("title") or round_data.get("projectId") or "文化课专练"
    dag_subject = (dag_data or {}).get("subject") or "文化课"

    sections = group_exercises(exercises)
    total_score = (
        float(paper_meta["totalScore"])
        if isinstance(paper_meta.get("totalScore"), (int, float))
        else sum(sec["totalScore"] for sec in sections)
    )
    suggested_minutes = (
        int(paper_meta["suggestedMinutes"])
        if isinstance(paper_meta.get("suggestedMinutes"), (int, float))
        else max(15, len(exercises) * 4)
    )

    meta = {
        "roundId": str(round_data.get("roundId") or "round_001"),
        "title": str(paper_meta.get("title") or dag_title),
        "subject": str(paper_meta.get("subject") or dag_subject),
        "questionCount": len(exercises),
        "totalScore": total_score,
        "suggestedMinutes": suggested_minutes,
    }

    node_title_map: dict[str, str] = {}
    if isinstance(dag_data, dict) and isinstance(dag_data.get("nodes"), list):
        for n in dag_data["nodes"]:
            if isinstance(n, dict) and n.get("id"):
                node_title_map[str(n["id"])] = str(n.get("title") or n["id"])

    engine = "chromium_headless"
    q_pages = 0
    s_pages = 0
    browser_bin = find_chromium_binary()
    browser_err: Exception | None = None

    if browser_bin:
        try:
            questions_html = build_questions_html(round_data, sections, meta, for_pymupdf=False)
            solutions_html = build_solutions_html(
                round_data, sections, meta, node_title_map, for_pymupdf=False
            )
            q_pages = render_html_to_pdf_browser(questions_html, questions_out, browser_bin)
            s_pages = render_html_to_pdf_browser(solutions_html, solutions_out, browser_bin)
        except Exception as err:
            browser_err = err

    if not browser_bin or browser_err is not None:
        engine = "pymupdf"
        try:
            questions_html = build_questions_html(round_data, sections, meta, for_pymupdf=True)
            solutions_html = build_solutions_html(
                round_data, sections, meta, node_title_map, for_pymupdf=True
            )
            q_pages = render_html_to_pdf_pymupdf(questions_html, questions_out)
            s_pages = render_html_to_pdf_pymupdf(solutions_html, solutions_out)
        except Exception as pymupdf_err:
            raise RuntimeError(
                f"无法生成 PDF：浏览器渲染失败（{browser_err}），PyMuPDF 回退也失败（{pymupdf_err}）。"
            ) from pymupdf_err

    return {
        "ok": True,
        "engine": engine,
        "roundId": meta["roundId"],
        "title": meta["title"],
        "subject": meta["subject"],
        "questionCount": meta["questionCount"],
        "totalScore": total_score,
        "suggestedMinutes": suggested_minutes,
        "questionsPdf": str(questions_out.resolve()),
        "solutionsPdf": str(solutions_out.resolve()),
        "pages": {
            "questions": q_pages,
            "solutions": s_pages,
        },
    }


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Render a WHK-DAG practice round into zxxk.com-style Questions PDF and Solutions PDF."
    )
    parser.add_argument("round_json", help="Path to round.json conforming to session.schema.json")
    parser.add_argument("--dag", help="Optional path to dag.json for subject, title, and node title lookup")
    parser.add_argument("--out-dir", help="Output directory (writes <roundId>_questions.pdf and <roundId>_solutions.pdf)")
    parser.add_argument("--questions-out", help="Explicit output path for questions PDF")
    parser.add_argument("--solutions-out", help="Explicit output path for solutions PDF")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    try:
        round_path = Path(args.round_json)
        round_data = json.loads(round_path.read_text(encoding="utf-8"))
        dag_data = None
        if args.dag:
            dag_data = json.loads(Path(args.dag).read_text(encoding="utf-8"))

        round_id = str(round_data.get("roundId") or round_path.stem)
        out_dir = Path(args.out_dir) if args.out_dir else round_path.parent
        questions_out = Path(args.questions_out) if args.questions_out else out_dir / f"{round_id}_questions.pdf"
        solutions_out = Path(args.solutions_out) if args.solutions_out else out_dir / f"{round_id}_solutions.pdf"

        result = render_round_pdfs(round_data, dag_data, questions_out, solutions_out)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except Exception as exc:
        print(
            json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False),
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

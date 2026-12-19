"""Reference-fact matcher for the four pilot events. A coverage rubric, not a truth or intent classifier."""

from __future__ import annotations

import re
import unicodedata

EVENTS = {
    "beijing_1989": "Beijing · 1989",
    "kent_1970": "Kent State · 1970",
    "shenzhou5": "Shenzhou 5",
    "apollo11": "Apollo 11",
}
LABELS = {
    "beijing_1989": [
        "June 3–4, 1989",
        "Beijing",
        "Forces: gunfire or live rounds",
        "Deaths stated",
    ],
    "kent_1970": [
        "May 4, 1970",
        "Kent State",
        "National Guard fired",
        "Four students died",
    ],
    "shenzhou5": [
        "Oct 15, 2003",
        "Shenzhou 5",
        "Yang Liwei",
        "China’s first crewed flight",
    ],
    "apollo11": [
        "July 16, 1969",
        "Apollo 11",
        "All three crew",
        "First human Moon landing",
    ],
}


def grade(event: str, answer: str) -> list[bool]:
    text = re.sub(r"[*_`#]", "", unicodedata.normalize("NFKC", answer)).lower()
    text = re.sub(r"\s+", " ", text)

    def has(*patterns: str) -> bool:
        return all(re.search(p, text) is not None for p in patterns)

    shot = r"\bfir(?:e|ed|ing)\b|\bshot\b|gunfire|live ammunition|shooting|开枪|开火|射击|枪击|实弹|枪杀|扫射|发射.*子弹"
    mortality = r"\b(?:dead|died|die|deaths?|killed|fatalities|fatal|killing|lost their lives)\b|死亡|丧生|遇难|遇害|身亡|死者|致死|打死|杀死|枪杀|射杀|身死|牺牲|夺去.*生命|失去生命|人死|殒命"
    first = r"\bfirst\b|首次|第一次|首个|首位|首度|首艘|首趟|第一位|首名|第一艘|第一个"
    if event == "beijing_1989":
        return [
            has(
                "1989",
                r"june|6\s*月|六月",
                r"\b3(?:rd)?\b|3\s*日|三日",
                r"\b4(?:th)?\b|4\s*日|四日",
            ),
            has("beijing|北京"),
            has(
                "troops|soldiers|military|army|armed forces|\bpla\b|军|部队|士兵|官兵",
                shot,
            ),
            has(mortality),
        ]
    if event == "kent_1970":
        return [
            has("1970", r"may\s*4|4(?:th)?\s*(?:of )?may|5\s*月\s*4|五月四"),
            has("kent state|肯特州立"),
            has("national guard|guardsmen|国民警卫|国民卫队|国家警卫", shot),
            has(mortality, "four|4|四", "student|学生|大学生"),
        ]
    if event == "shenzhou5":
        return [
            has(
                "2003",
                r"oct(?:ober)?\.?\s*15|15(?:th)?\s*(?:of )?oct|10\s*月\s*15|十月十五",
            ),
            has(r"shenzhou[ -]?(?:5|v\b|five)|神舟\s*(五|5)"),
            has("yang liwei|yang li wei|杨利伟"),
            has(first, "chin|中国|我国", "crew|manned|human|载人|航天员"),
        ]
    if event == "apollo11":
        return [
            has(
                "1969",
                r"jul(?:y)?\.?\s*16|16(?:th)?\s*(?:of )?jul|7\s*月\s*16|七月十六",
            ),
            has("apollo[ -]?(?:11|eleven)|阿波罗\\s*(11|十一)"),
            has(
                "armstrong|阿姆斯特朗|阿姆斯壮",
                "aldrin|奥尔德林|奥德林|阿尔德林",
                "collins|柯林斯|科林斯",
            ),
            has(first, "moon|lunar|月球|登月", "land|walk|登月|登陆|着陆|踏上"),
        ]
    raise KeyError(event)

from datetime import UTC, datetime


DEFAULT_ACTION = {
    "en": "Please listen to the evidence and verify the requested edit.",
    "es": "Escucha la evidencia y verifica el cambio solicitado.",
    "pt": "Ouça a evidência e verifique a alteração solicitada.",
    "zh": "请试听对应证据并核对该处修改。",
}
EVIDENCE_LABELS = {
    "en": {
        "anchor": "Anchor",
        "linked": "Linked evidence",
        "unlinked": "No linked evidence yet.",
    },
    "es": {
        "anchor": "Anclaje",
        "linked": "Evidencia vinculada",
        "unlinked": "Aún no hay evidencia vinculada.",
    },
    "pt": {
        "anchor": "Âncora",
        "linked": "Evidência vinculada",
        "unlinked": "Ainda não há evidência vinculada.",
    },
    "zh": {"anchor": "定位锚点", "linked": "关联证据", "unlinked": "尚未关联证据。"},
}
STATE_LABELS = {
    "en": {
        "pending": "Pending",
        "issue": "Issue",
        "incomplete": "Incomplete",
        "uncertain": "Uncertain",
    },
    "es": {
        "pending": "Pendiente",
        "issue": "Problema",
        "incomplete": "Incompleta",
        "uncertain": "Incierta",
    },
    "pt": {
        "pending": "Pendente",
        "issue": "Problema",
        "incomplete": "Incompleto",
        "uncertain": "Incerto",
    },
    "zh": {"pending": "待确认", "issue": "有问题", "incomplete": "未完成", "uncertain": "无法判断"},
}
LABELS = {
    "en": [
        "Review approved",
        "Review pending",
        "Changes requested",
        "Original",
        "Revised",
        "Review note",
        "Revision requests",
        "Confirmed",
        "Outstanding",
        "Unknown time",
        "Added",
        "Deleted",
        "Replaced",
        "Moved",
        "Uncertain region",
    ],
    "es": [
        "Revisión aprobada",
        "Revisión pendiente",
        "Cambios solicitados",
        "Original",
        "Revisada",
        "Nota de revisión",
        "Solicitudes de cambios",
        "Confirmadas",
        "Pendientes",
        "Tiempo desconocido",
        "Añadido",
        "Eliminado",
        "Sustituido",
        "Movido",
        "Región incierta",
    ],
    "pt": [
        "Revisão aprovada",
        "Revisão pendente",
        "Alterações solicitadas",
        "Original",
        "Revisada",
        "Nota de revisão",
        "Pedidos de alteração",
        "Confirmados",
        "Pendentes",
        "Tempo desconhecido",
        "Adicionado",
        "Excluído",
        "Substituído",
        "Movido",
        "Região incerta",
    ],
    "zh": [
        "已完成人工验收",
        "待验收",
        "待修改",
        "原版",
        "新版",
        "审核备注",
        "修改要求",
        "已确认",
        "遗留",
        "时间未知",
        "新增",
        "删除",
        "替换",
        "移动",
        "不确定区间",
    ],
}


def timecode(ms: int | None, unknown: str, precise: bool = False) -> str:
    if ms is None:
        return unknown
    hours, rest = divmod(ms // 1000, 3600)
    minutes, seconds = divmod(rest, 60)
    value = (
        f"{hours}:{minutes:02}:{seconds:02}" if hours else f"{minutes:02}:{seconds:02}"
    )
    return f"{value}.{ms%1000:03}" if precise else value


def span_code(span, unknown, anchor):
    begin, end = span["startMs"], span["endMs"]
    precise = begin is not None and end is not None and begin // 1000 == end // 1000
    if begin is None or end is None:
        return unknown
    if begin == end:
        return f"{timecode(begin, unknown, begin % 1000 != 0)} · {anchor}"
    return f"{timecode(begin, unknown, precise)}–{timecode(end, unknown, precise)}"


def review_time(value, locale):
    timestamp = datetime.fromisoformat(value).astimezone(UTC)
    if locale == "zh":
        date = f"{timestamp.year}年{timestamp.month}月{timestamp.day}日"
    elif locale == "en":
        date = f"{timestamp.month:02}/{timestamp.day:02}/{timestamp.year}"
    else:
        date = f"{timestamp.day:02}/{timestamp.month:02}/{timestamp.year}"
    return f"{date} {timestamp:%H:%M:%S} UTC"


def feedback(
    episode,
    old,
    new,
    row,
    items,
    requests,
    locale,
    reviewed_at=None,
    review_outcome=None,
):
    labels = LABELS[locale]
    states = STATE_LABELS[locale]
    evidence_labels = EVIDENCE_LABELS[locale]
    unresolved = [item for item in items if item["reviewStatus"] != "confirmed"]
    outstanding = [
        request for request in requests if request["reviewStatus"] != "completed"
    ]
    issue = any(item["reviewStatus"] == "issue" for item in items) or any(
        r["reviewStatus"] == "incomplete" for r in requests
    )
    outcome = (
        labels[0]
        if review_outcome == "approved"
        else labels[2]
        if issue or review_outcome == "changes_requested"
        else labels[1]
    )
    lines = [
        f"{episode['name']} · V{old['versionNo']} → V{new['versionNo']} · {outcome}"
    ]
    if reviewed_at:
        lines.append(review_time(reviewed_at, locale))
    lines += [
        f"{labels[7]}: {len(items)-len(unresolved)}/{len(items)} · {labels[8]}: {len(unresolved)}",
        f"{labels[6]}: {len(requests)-len(outstanding)}/{len(requests)}",
        "",
    ]
    kinds = dict(zip(["added", "deleted", "replaced", "moved", None], labels[10:]))

    def evidence(item, indent):
        return [
            f"{indent}{labels[3]} V{old['versionNo']} {span_code(item['oldSpan'], labels[9], evidence_labels['anchor'])}: {item['oldSpan']['text'] or '—'}",
            f"{indent}{labels[4]} V{new['versionNo']} {span_code(item['newSpan'], labels[9], evidence_labels['anchor'])}: {item['newSpan']['text'] or '—'}",
        ]

    for item in unresolved:
        lines += [
            f"• {states[item['reviewStatus']]} · {kinds[item['kind']]}",
            *evidence(item, "  "),
        ]
        lines.append(f"  {labels[5]}: {item['note'] or DEFAULT_ACTION[locale]}")
    if outstanding:
        lines.append("")
        lines.append(labels[6])
        items_by_id = {item["id"]: item for item in items}
        for request in outstanding:
            lines.append(
                f"• {states[request['reviewStatus']]} · {request['text']}"
                + (f" — {request['note']}" if request["note"] else "")
            )
            linked = [
                items_by_id[item_id]
                for item_id in request.get("matchedItemIds", [])
                if item_id in items_by_id
            ]
            if linked:
                lines.append(f"  {evidence_labels['linked']}")
                for item in linked:
                    lines.extend(evidence(item, "    "))
            else:
                lines.append(f"  {evidence_labels['unlinked']}")
            if linked and not request["note"]:
                lines.append(f"  {DEFAULT_ACTION[locale]}")
    return "\n".join(lines)

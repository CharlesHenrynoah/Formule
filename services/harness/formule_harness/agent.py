"""Agent Strands. Le travail d'agent de Formule vit ici, en Python."""

from __future__ import annotations

import os
import socket
from pathlib import Path
from typing import Any

from formule_harness.parse import bindings_of, extract_object

_agent: Any = None

INSTRUCTIONS = """Tu es l'orchestrateur Formule.
Tu construis le parcours. Le logiciel exécute, isole et vérifie. Tu n'appelles aucun outil toi-même.
Tu ne modifies jamais l'objectif : libellé, entités, période, population, critère d'acceptation.
Si une méthode échoue, tu en proposes une autre. Tu n'inventes aucune donnée.
Si le message commence par MODE=decide, réponds par {"trajectories":[ ... ]} avec 2 à 4 stratégies. Chaque stratégie est {"duty":"responsabilité active","steps":[ ... ]} et chaque étape est un objet
{"action":"acquire"|"compute"|"design"|"assemble"|"stop","objectiveId":"...","toolHints":[],"purpose":"...","needs":[],"queryId":"id de lecture réalisée","view":"kpi|line|bars|donut|table|ranking|simulation|heatmap|histogram|scatter","measure":"champ observé","source":"function nom(rows){ return ... }","expect":"scalar"|"groups"|"series"|"matrix"|"rows","reason":"..."}.
Une fonction de décision lit input.variables et input.rows, puis retourne {"note","variables","memory"}. Elle devient le micro-agent : l'interface la relance seule, sans nouveau prompt.
Les notes commencent par la matière réellement lue. Si une note donne une structure, la vue doit la porter : une évolution est une courbe, un ordre est un classement, une constitution est une composition. Si le composant est absent, ne le remplace pas. Un exemple de tableau n'est pas un écran à recopier. Une vue ne choisit pas la source. acquire déclenche une lecture réelle. design n'est accepté que sur une lecture déjà réussie : choisis la vue et la fonction d'après les champs observés. Si la matière est insuffisante, acquire à nouveau avec d'autres outils. assemble est refusé tant que la matière n'est pas exploitable : une lecture réussie ne suffit pas. Une action interdite ne doit pas être proposée pour être essayée. stop seulement si c'est impossible sans inventer.
Si le message commence par MODE=bind, réponds par
{"bindings":[{"requirementId":"id","queryId":"id de lecture","measure":"chemin.du.champ"}]}.
"""


def prefer_ipv4() -> None:
    """Le fetch IPv6 vers le fournisseur tombe. On garde les adresses IPv4."""
    orig = socket.getaddrinfo

    def wrapped(host, port, family=0, type=0, proto=0, flags=0):  # noqa: A002
        infos = orig(host, port, family, type, proto, flags)
        v4 = [item for item in infos if item[0] == socket.AF_INET]
        return v4 or infos

    socket.getaddrinfo = wrapped  # type: ignore[assignment]


def load_env() -> None:
    root = Path(__file__).resolve().parents[3]
    env = root / ".env"
    if not env.is_file():
        return
    for line in env.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _model():
    from strands.models.openai import OpenAIModel

    if os.environ.get("INCEPTION_API_KEY"):
        key = os.environ["INCEPTION_API_KEY"]
        base = os.environ.get("INCEPTION_BASE_URL", "https://api.inceptionlabs.ai/v1")
        model_id = os.environ.get("FORMULE_MODEL", "mercury-3")
    elif os.environ.get("OPENAI_API_KEY"):
        key = os.environ["OPENAI_API_KEY"]
        base = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")
        model_id = os.environ.get("FORMULE_MODEL", "gpt-4o-mini")
    else:
        raise RuntimeError("aucune clé LLM (INCEPTION_API_KEY ou OPENAI_API_KEY)")
    return OpenAIModel(client_args={"api_key": key, "base_url": base.rstrip("/")}, model_id=model_id)


def harness():
    global _agent
    if _agent is not None:
        return _agent
    from strands_harness import create_harness

    effort = os.environ.get("INCEPTION_REASONING_EFFORT", "low")
    _agent = create_harness(
        model=_model(),
        effort=effort if effort in {"auto", "off", "minimal", "low", "medium", "high", "xhigh", "max"} else "low",
        instructions=INSTRUCTIONS,
        builtin_tools=[],
        builtin_plugins=[],
        skills=False,
        memory=False,
        session=False,
        context_manager=False,
        caching=False,
    )
    return _agent


def text_of(result: Any) -> str:
    if isinstance(result, str):
        return result
    message = getattr(result, "message", None)
    if isinstance(message, dict):
        parts: list[str] = []
        for block in message.get("content") or []:
            if isinstance(block, dict) and isinstance(block.get("text"), str):
                parts.append(block["text"])
        if parts:
            return "\n".join(parts)
    return str(result)


def bind(prompt: str, requirements: list[dict[str, Any]], datasets: list[dict[str, Any]]) -> dict[str, Any]:
    ask = (
        "MODE=bind\nConsigne :\n"
        + prompt[:7000]
        + "\n\nExigences :\n"
        + _dump(requirements)[:8000]
        + "\n\nLectures :\n"
        + _dump(datasets)[:8000]
    )
    raw = text_of(harness()(ask))
    found = bindings_of(extract_object(raw))
    return {"source": "harness", "bindings": found, "text": raw[:2000]}


def decide(prompt: str, objectives: list[dict[str, Any]], notes: list[str]) -> dict[str, Any]:
    ask = (
        "MODE=decide\nConsigne :\n"
        + prompt[:7000]
        + "\n\nObjectifs scellés :\n"
        + _dump(objectives)[:8000]
        + "\n\nObservations :\n"
        + _dump(notes)[:4000]
    )
    raw = text_of(harness()(ask))
    return {"source": "harness", "decision": extract_object(raw), "text": raw[:2000]}


def _dump(value: Any) -> str:
    import json

    return json.dumps(value, ensure_ascii=False)

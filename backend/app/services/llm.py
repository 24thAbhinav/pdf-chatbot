from functools import lru_cache

from openai import OpenAI

from app.core.config import settings


@lru_cache
def _client() -> OpenAI:
    return OpenAI(api_key=settings.OPENCODE_API_KEY, base_url=settings.OPENCODE_BASE_URL)


def embed_texts(texts: list[str]) -> list[list[float]]:
    client = _client()
    vectors: list[list[float]] = []
    for start in range(0, len(texts), 64):
        batch = texts[start:start + 64]
        response = client.embeddings.create(model=settings.EMBEDDING_MODEL, input=batch)
        vectors.extend(item.embedding for item in sorted(response.data, key=lambda d: d.index))
    return vectors


def chat_completion(messages: list[dict[str, str]]) -> tuple[str, int]:
    client = _client()
    response = client.chat.completions.create(model=settings.CHAT_MODEL, messages=messages)
    content = response.choices[0].message.content or ""
    tokens = response.usage.total_tokens if response.usage else 0
    return content, tokens

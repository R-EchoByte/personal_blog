from __future__ import annotations

from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator


def validate_web_url(value: str) -> str:
    value = value.strip()
    parsed = urlsplit(value)
    if value and (parsed.scheme not in {"https", "http"} or not parsed.hostname):
        raise ValueError("链接必须为完整的 http 或 https 地址")
    return value


class SoftwareMetadata(BaseModel):
    software_id: str = Field(default="", max_length=80, pattern=r"^[A-Za-z0-9_-]*$")
    version: str = Field(default="", max_length=80)
    architecture: str = Field(default="", max_length=40)
    developer: str = Field(default="", max_length=120)
    homepage_url: str = Field(default="", max_length=2000)
    license: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=12000)
    icon_url: str = Field(default="", max_length=2000)
    screenshots: list[str] = Field(default_factory=list, max_length=8)
    changelog: str = Field(default="", max_length=8000)
    featured: bool = False

    @field_validator("homepage_url", "icon_url")
    @classmethod
    def web_url(cls, value: str) -> str:
        return validate_web_url(value)

    @field_validator("screenshots")
    @classmethod
    def screenshot_urls(cls, values: list[str]) -> list[str]:
        if any(not value.strip() or len(value) > 2000 for value in values):
            raise ValueError("截图地址不能为空且长度不能超过 2000")
        return [validate_web_url(value) for value in values]


class ResourceUpdateRequest(SoftwareMetadata):
    name: str = Field(default="", min_length=1, max_length=80)
    summary: str = Field(default="", min_length=1, max_length=160)
    category: str = Field(default="", min_length=1, max_length=20)
    platforms: list[str] = Field(default_factory=list, max_length=4)
    tags: list[str] = Field(default_factory=list, max_length=6)
    note: str = Field(default="", max_length=400)

from typing import Literal
from pydantic import BaseModel, Field, StringConstraints
from typing_extensions import Annotated

Id = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")]
Language = Literal["auto", "en", "es", "pt", "zh"]
Locale = Literal["en", "es", "pt", "zh"]


class EpisodeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)


class VersionCreate(BaseModel):
    fileName: str = Field(min_length=1, max_length=255)
    size: int = Field(gt=0, le=1024**3)
    idempotencyKey: Id | None = None
    uploadDigest: Annotated[
        str, StringConstraints(pattern=r"^[a-f0-9]{64}$")
    ] | None = None


class ComparisonQuote(BaseModel):
    episodeId: Id
    oldVersionId: Id
    newVersionId: Id
    language: Language = "auto"


class RevisionRequestCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class RevisionRequestUpdate(RevisionRequestCreate):
    expectedUpdatedAt: str


class ComparisonCreate(ComparisonQuote):
    revisionRequestIds: list[Id] = Field(default_factory=list, max_length=100)
    revisionRequests: list[
        Annotated[str, StringConstraints(max_length=2000, min_length=1)]
    ] = Field(default_factory=list, max_length=100)
    idempotencyKey: Id
    supersedesComparisonId: Id | None = None


class ReviewPatch(BaseModel):
    resultId: Id
    expectedRevision: int = Field(ge=0)
    reviewStatus: Literal["pending", "confirmed", "issue"]
    note: str = Field(default="", max_length=3000)


class RequestPatch(BaseModel):
    resultId: Id
    expectedRevision: int = Field(ge=0)
    reviewStatus: Literal["pending", "completed", "incomplete", "uncertain"]
    note: str = Field(default="", max_length=3000)
    matchedItemIds: list[str] = Field(default_factory=list, max_length=100)


class ReportCreate(BaseModel):
    resultId: Id
    expectedRevision: int = Field(ge=0)
    locale: Locale = "en"


class ApprovalCreate(ReportCreate):
    outcome: Literal["approved", "changes_requested"] = "approved"

"""Response models (ARCHITECTURE §7). `frontend/src/lib/types.ts` mirrors these."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Status = Literal["yes", "no", "legacy", "nonstandard"]
Mode = Literal["all", "official", "classical"]
Standard = Literal["official", "classical"]
Origin = Literal[
    "belarusian", "polonism", "russianism", "ukrainianism", "dialectism", "typo", "unknown"
]
Confidence = Literal["high", "medium", "low"]


class SourceRef(BaseModel):
    id: str
    short: str
    title: str
    url: str | None = None


class StandardStatus(BaseModel):
    status: Status
    sources: list[SourceRef] = []
    # False when the word was matched by an inflected form that this standard's data lacks.
    form_found: bool = True


class Bridge(BaseModel):
    to_standard: Standard
    lemma: str
    key: str


class Gloss(BaseModel):
    ru: str
    source: str


class Definition(BaseModel):
    text: str
    source: str
    senses: list[str] = []
    examples: list[str] = []


class FormItem(BaseModel):
    form: str
    display: str | None = None
    tag: str | None = None
    standard: Literal["official", "classical", "nonstandard"]


class BeResult(BaseModel):
    lemma: str
    key: str
    pos: str | None
    matched_form: str | None
    official: StandardStatus
    classical: StandardStatus
    bridge: Bridge | None
    gloss: Gloss | None
    definition: Definition | None = None
    note: str | None
    forms: list[FormItem]


class RuOfficial(BaseModel):
    lemma: str
    key: str
    source: str


class RuClassical(BaseModel):
    lemma: str
    key: str
    derived: bool


class RuResult(BaseModel):
    lemma: str
    key: str
    official: list[RuOfficial]
    classical: list[RuClassical]


class Suggestion(BaseModel):
    lemma: str
    key: str
    official: bool
    classical: bool


class AiCachedSummary(BaseModel):
    likely_origin: Origin
    # First alternative that was verified against the dictionaries, if any.
    suggestion: str | None = None


class CheckResponse(BaseModel):
    query: str
    key: str
    dataset: str
    be: list[BeResult]
    ru: RuResult | None
    suggestions: list[Suggestion]
    ai_cached: AiCachedSummary | None


class AutocompleteItem(BaseModel):
    key: str
    lemma: str
    lang: Literal["be", "ru"]
    official: bool
    classical: bool


class AutocompleteResponse(BaseModel):
    query: str
    items: list[AutocompleteItem]


class Alternative(BaseModel):
    word: str
    key: str | None
    verified: bool


class AiRequest(BaseModel):
    q: str = Field(max_length=200)
    lemma: str | None = Field(default=None, max_length=200)
    pos: str | None = Field(default=None, max_length=32)


class AuthUser(BaseModel):
    id: int
    username: str | None = None
    first_name: str | None = None
    photo_url: str | None = None


class TelegramLoginRequest(BaseModel):
    id: int
    auth_date: int
    hash: str
    first_name: str | None = None
    last_name: str | None = None
    username: str | None = None
    photo_url: str | None = None


class Credits(BaseModel):
    """AI breakdowns left this week for the caller. `enabled` is false without an API key."""

    enabled: bool = True
    limit: int
    remaining: int
    free_remaining: int = 0
    paid_remaining: int = 0
    resets_at: datetime
    is_admin: bool = False
    user: AuthUser | None = None
    bot_username: str | None = None


CreditEventKind = Literal["spend", "refund", "purchase", "stars_refund"]
CreditBucket = Literal["free", "paid"]


class CreditEventOut(BaseModel):
    id: int
    kind: CreditEventKind
    bucket: CreditBucket
    delta: int
    action: str
    ref: str
    created_at: datetime


class StarPackOut(BaseModel):
    id: str
    credits: int
    stars: int
    title: str


class InvoiceRequest(BaseModel):
    credits: int | None = Field(default=None, ge=1, le=500)
    pack_id: str | None = Field(default=None, min_length=1, max_length=32)

    @model_validator(mode="after")
    def require_credits_or_pack(self) -> "InvoiceRequest":
        if self.credits is None and self.pack_id is None:
            raise ValueError("credits or pack_id is required")
        return self


class InvoiceResponse(BaseModel):
    invoice_url: str
    payment_id: str
    pack: StarPackOut


class ProfileResponse(BaseModel):
    credits: Credits
    packs: list[StarPackOut]
    stars_enabled: bool
    stars_per_credit: int = 3
    min_credits: int = 1
    max_credits: int = 500
    active_referral: str | None = None
    events: list[CreditEventOut]


TextStatus = Literal["ok", "wrong_standard", "russian", "nonstandard", "unknown"]
EditCategory = Literal[
    "russianism",
    "polonism",
    "ukrainianism",
    "orthography",
    "grammar",
    "punctuation",
    "typo",
    "usage",
    "collocation",
    "other",
]
VerificationSource = Literal["dictionary", "corpus", "unverified"]


TextAiMode = Literal["simple", "deep"]


class TextScanRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4096)
    standard: Standard = "official"


class TextAiRequest(TextScanRequest):
    mode: TextAiMode = "simple"


class TextToken(BaseModel):
    text: str
    is_word: bool
    key: str | None = None
    status: TextStatus = "ok"
    note: str | None = None
    suggestions: list[str] = []


class TextScanSummary(BaseModel):
    total_words: int
    ok: int
    flagged: int


class TextScanResponse(BaseModel):
    text: str
    standard: Standard
    tokens: list[TextToken]
    summary: TextScanSummary


class SegmentEvidence(BaseModel):
    query: str
    total_count: int
    deep_link: str
    example: str | None = None


class DiffSegment(BaseModel):
    kind: Literal["equal", "change"]
    original: str
    replacement: str
    category: EditCategory | None = None
    reason: str | None = None
    verified: bool | None = None
    verified_by: VerificationSource | None = None
    evidence: SegmentEvidence | None = None


class CorpusQueryRef(BaseModel):
    word: str
    total_count: int
    deep_link: str


class TextAiResponse(BaseModel):
    original: str
    corrected: str
    standard: Standard
    mode: TextAiMode = "simple"
    segments: list[DiffSegment]
    edits_count: int
    credits: Credits | None = None
    corpus_queries: list[CorpusQueryRef] = []


class ReferralRedeemRequest(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class ReferralCodeOut(BaseModel):
    code: str
    label: str
    extra_credits: int
    enabled: bool
    used_this_week: int
    limit: int
    created_at: datetime


class ReferralCodeCreate(BaseModel):
    code: str | None = Field(default=None, max_length=32)
    label: str = Field(default="", max_length=120)
    extra_credits: int = Field(default=10, ge=1, le=10000)


class ReferralCodeUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=120)
    extra_credits: int | None = Field(default=None, ge=1, le=10000)
    enabled: bool | None = None


class TelegramGrantOut(BaseModel):
    telegram_user_id: int
    label: str
    extra_credits: int
    enabled: bool
    used_this_week: int
    limit: int
    created_at: datetime


class TelegramGrantCreate(BaseModel):
    telegram_user_id: int = Field(gt=0)
    label: str = Field(default="", max_length=120)
    extra_credits: int = Field(default=10, ge=1, le=10000)


class TelegramGrantUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=120)
    extra_credits: int | None = Field(default=None, ge=1, le=10000)
    enabled: bool | None = None


class AdminOverview(BaseModel):
    week: date
    base_limit: int
    global_used_today: int
    global_daily_limit: int
    codes: list[ReferralCodeOut]
    telegram_grants: list[TelegramGrantOut]


class AiResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    key: str
    cached: bool
    model: str
    likely_origin: Origin
    summary: str
    etymology: str | None = None
    examples: list[str] = []
    confidence: Confidence
    alternatives_official: list[Alternative]
    alternatives_classical: list[Alternative]
    credits: Credits | None = None


class WordOfDay(BaseModel):
    day: date
    result: BeResult


class PopularWord(BaseModel):
    lemma: str
    key: str
    lang: Literal["be", "ru"]
    official: bool
    classical: bool


class Popular(BaseModel):
    days: int
    words: list[PopularWord]


class HitRequest(BaseModel):
    q: str = Field(max_length=200)


class CorpusToken(BaseModel):
    text: str
    matched: bool = False


class CorpusSubcorpus(BaseModel):
    id: str
    label: str


class CorpusExample(BaseModel):
    tokens: list[CorpusToken]
    text: str
    subcorpus: str
    subcorpus_label: str
    author: str | None = None
    title: str | None = None
    year: str | None = None
    style_genres: list[str] = []
    source_link: str | None = None


class CorpusCluster(BaseModel):
    phrase: str
    count: int


class CorpusResponse(BaseModel):
    query: str
    key: str
    total_count: int
    subcorpuses: list[CorpusSubcorpus] = []
    examples: list[CorpusExample] = []
    deep_link: str
    cached: bool = False

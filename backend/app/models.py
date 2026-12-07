"""SQLAlchemy 2.0 mapping of the schema created by the Alembic migrations."""

import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, ForeignKey, SmallInteger, Text, func
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    type_annotation_map = {str: Text}


class Source(Base):
    __tablename__ = "sources"
    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    short: Mapped[str]
    category: Mapped[str]
    license: Mapped[str | None]
    url: Mapped[str | None]


class Lemma(Base):
    __tablename__ = "lemmas"
    id: Mapped[int] = mapped_column(primary_key=True)
    lemma_display: Mapped[str]
    lemma_normalized: Mapped[str]
    lang: Mapped[str]
    pos: Mapped[str | None]
    in_official: Mapped[bool] = mapped_column(default=False)
    official_legacy: Mapped[bool] = mapped_column(default=False)
    in_classical: Mapped[bool] = mapped_column(default=False)
    sources_json: Mapped[list] = mapped_column(JSONB, default=list)


class Wordform(Base):
    __tablename__ = "wordforms"
    form_normalized: Mapped[str] = mapped_column(primary_key=True)
    lemma_id: Mapped[int] = mapped_column(
        ForeignKey("lemmas.id", ondelete="CASCADE"), primary_key=True
    )
    standard: Mapped[str] = mapped_column(primary_key=True)
    tag: Mapped[str | None]
    form_display: Mapped[str | None] = mapped_column(default=None)


class LemmaLink(Base):
    __tablename__ = "lemma_links"
    official_lemma_id: Mapped[int] = mapped_column(
        ForeignKey("lemmas.id", ondelete="CASCADE"), primary_key=True
    )
    classical_lemma_id: Mapped[int] = mapped_column(
        ForeignKey("lemmas.id", ondelete="CASCADE"), primary_key=True
    )
    method: Mapped[str] = mapped_column(default="taraskevizer")


class Translation(Base):
    __tablename__ = "translations"
    ru_lemma_id: Mapped[int] = mapped_column(
        ForeignKey("lemmas.id", ondelete="CASCADE"), primary_key=True
    )
    be_lemma_id: Mapped[int] = mapped_column(
        ForeignKey("lemmas.id", ondelete="CASCADE"), primary_key=True
    )
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), primary_key=True)
    rank: Mapped[int] = mapped_column(SmallInteger)


class AiCache(Base):
    __tablename__ = "ai_cache"
    normalized_word: Mapped[str] = mapped_column(primary_key=True)
    prompt_version: Mapped[str] = mapped_column(primary_key=True)
    model: Mapped[str]
    response_json: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )


class AiRate(Base):
    __tablename__ = "ai_rate"
    bucket: Mapped[str] = mapped_column(primary_key=True)
    count: Mapped[int] = mapped_column(default=0)


class WordOfDay(Base):
    __tablename__ = "word_of_day"
    day: Mapped[date] = mapped_column(primary_key=True)
    key: Mapped[str]
    picked_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())


class SearchHit(Base):
    __tablename__ = "search_hits"
    day: Mapped[date] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(primary_key=True)
    lang: Mapped[str] = mapped_column(primary_key=True)
    visitor: Mapped[str] = mapped_column(primary_key=True)


class HiddenWord(Base):
    __tablename__ = "hidden_words"
    key: Mapped[str] = mapped_column(primary_key=True)
    lang: Mapped[str] = mapped_column(primary_key=True)


class AiCredit(Base):
    __tablename__ = "ai_credits"
    subject: Mapped[str] = mapped_column(primary_key=True)
    week: Mapped[date] = mapped_column(primary_key=True)
    used: Mapped[int] = mapped_column(default=0)


class DatasetMeta(Base):
    __tablename__ = "dataset_meta"
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[str]


class ReferralCode(Base):
    __tablename__ = "referral_codes"
    code: Mapped[str] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(default="")
    extra_credits: Mapped[int] = mapped_column(default=10)
    enabled: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )


class TelegramGrant(Base):
    __tablename__ = "telegram_grants"
    telegram_user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    label: Mapped[str] = mapped_column(default="")
    extra_credits: Mapped[int] = mapped_column(default=10)
    enabled: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )


class User(Base):
    __tablename__ = "users"
    telegram_user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    username: Mapped[str] = mapped_column(default="")
    first_name: Mapped[str] = mapped_column(default="")
    photo_url: Mapped[str] = mapped_column(default="")
    paid_credits: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )


class CreditEvent(Base):
    __tablename__ = "credit_events"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    subject: Mapped[str]
    telegram_user_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    kind: Mapped[str]
    bucket: Mapped[str]
    delta: Mapped[int]
    action: Mapped[str] = mapped_column(default="")
    ref: Mapped[str] = mapped_column(default="")
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )


class StarPayment(Base):
    __tablename__ = "star_payments"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    telegram_user_id: Mapped[int] = mapped_column(BigInteger)
    pack_id: Mapped[str]
    payload: Mapped[str] = mapped_column(unique=True)
    credits_amount: Mapped[int]
    stars_amount: Mapped[int]
    status: Mapped[str] = mapped_column(default="pending")
    telegram_payment_charge_id: Mapped[str | None] = mapped_column(unique=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )
    paid_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)


class CorpusCache(Base):
    __tablename__ = "corpus_cache"
    normalized_word: Mapped[str] = mapped_column(primary_key=True)
    subcorpuses_key: Mapped[str] = mapped_column(primary_key=True)
    found: Mapped[bool] = mapped_column(default=False)
    response_json: Mapped[dict] = mapped_column(JSONB)
    fetched_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True))

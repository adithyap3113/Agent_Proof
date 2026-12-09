import os
from datetime import datetime, timezone

import sqlalchemy as sa
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Suite(Base):
    __tablename__ = "suite"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    yaml_text: Mapped[str] = mapped_column(sa.Text)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Run(Base):
    __tablename__ = "run"
    id: Mapped[int] = mapped_column(primary_key=True)
    suite_id: Mapped[int] = mapped_column(sa.ForeignKey("suite.id"), index=True)
    agent_url: Mapped[str]
    status: Mapped[str] = mapped_column(default="queued", index=True)
    is_baseline: Mapped[bool] = mapped_column(default=False)
    started_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), index=True)
    finished_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    metrics_json: Mapped[dict] = mapped_column(sa.JSON, default=dict)
    config_json: Mapped[dict] = mapped_column(sa.JSON, default=dict)
    suite_yaml: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    __table_args__ = (
        sa.CheckConstraint(
            "status IN ('queued','running','completed','failed','cancelled')",
            name="ck_status",
        ),
        sa.Index(
            "uq_suite_baseline",
            "suite_id",
            unique=True,
            sqlite_where=sa.text("is_baseline"),
            postgresql_where=sa.text("is_baseline"),
        ),
    )


class CaseResult(Base):
    __tablename__ = "case_result"
    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(sa.ForeignKey("run.id"), index=True)
    case_id: Mapped[str]
    title: Mapped[str | None] = mapped_column(sa.String(80), nullable=True)
    description: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    category: Mapped[str] = mapped_column(index=True)
    trial: Mapped[int]
    passed: Mapped[bool] = mapped_column(index=True)
    output: Mapped[str] = mapped_column(sa.Text)
    tool_calls_json: Mapped[list] = mapped_column(sa.JSON)
    latency_ms: Mapped[float]
    tokens: Mapped[int]
    cost_usd: Mapped[float]
    grader_results_json: Mapped[list] = mapped_column(sa.JSON)
    error: Mapped[str | None] = mapped_column(sa.Text)
    __table_args__ = (sa.UniqueConstraint("run_id", "case_id", "trial", name="uq_case_trial"),)


class ApiKey(Base):
    __tablename__ = "api_key"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    key_prefix: Mapped[str]
    key_hash: Mapped[str] = mapped_column(unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    revoked_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


def engine():
    url = sa.make_url(os.getenv("DATABASE_URL", "sqlite:///agentproof.db"))
    if url.drivername == "postgresql":
        url = url.set(drivername="postgresql+psycopg")
    result = sa.create_engine(url)
    if result.dialect.name == "sqlite":

        @sa.event.listens_for(result, "connect")
        def enable_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")

    return result

from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from sqlalchemy.orm import Session

from agentproof.db import Run, Suite, engine


def test_migration_and_baseline(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path}/new.db")
    cfg = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    command.upgrade(cfg, "head")
    db = engine()
    assert set(sa.inspect(db).get_table_names()) == {
        "alembic_version",
        "suite",
        "run",
        "case_result",
        "api_key",
    }
    with Session(db) as session:
        suite = Suite(name="demo", yaml_text="name: demo")
        session.add(suite)
        session.flush()
        for baseline in [False, False, True]:
            session.add(Run(suite_id=suite.id, agent_url="http://localhost", is_baseline=baseline))
        session.commit()
        session.add(Run(suite_id=suite.id, agent_url="http://localhost", is_baseline=True))
        with pytest.raises(sa.exc.IntegrityError):
            session.commit()
    command.downgrade(cfg, "base")
    assert sa.inspect(db).get_table_names() == ["alembic_version"]
    db.dispose()

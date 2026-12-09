"""phase4_suite_snapshot_and_cancel

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-08 13:05:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add suite_yaml snapshot and cancelled run status."""
    with op.batch_alter_table("run", schema=None) as batch_op:
        batch_op.add_column(sa.Column("suite_yaml", sa.Text(), nullable=True))
        batch_op.drop_constraint("ck_status", type_="check")
        batch_op.create_check_constraint(
            "ck_status",
            "status IN ('queued','running','completed','failed','cancelled')",
        )


def downgrade() -> None:
    """Revert suite_yaml snapshot and cancelled run status."""
    with op.batch_alter_table("run", schema=None) as batch_op:
        batch_op.drop_constraint("ck_status", type_="check")
        batch_op.create_check_constraint(
            "ck_status",
            "status IN ('queued','running','completed','failed')",
        )
        batch_op.drop_column("suite_yaml")

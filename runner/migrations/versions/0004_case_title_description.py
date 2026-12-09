"""add_case_title_description

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-08 21:25:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add optional title and description columns to case_result."""
    op.add_column("case_result", sa.Column("title", sa.String(length=80), nullable=True))
    op.add_column("case_result", sa.Column("description", sa.Text(), nullable=True))


def downgrade() -> None:
    """Drop title and description columns from case_result."""
    with op.batch_alter_table("case_result") as batch_op:
        batch_op.drop_column("description")
        batch_op.drop_column("title")

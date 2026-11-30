import os
import sqlalchemy as sa

e = sa.create_engine(os.environ["DATABASE_URL"])
insp = sa.inspect(e)
with e.connect() as c:
    for t in sorted(insp.get_table_names()):
        n = c.execute(sa.text(f'SELECT COUNT(*) FROM "{t}"')).scalar()
        print(f"{t}: {n}")
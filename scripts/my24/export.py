"""Owner-run snapshot. Uses libpq's configured connection and never imports Django."""
import argparse
import json
from pathlib import Path
import re
import shutil
from zoneinfo import ZoneInfo
import psycopg
from psycopg import sql

parser = argparse.ArgumentParser()
parser.add_argument("schema")
parser.add_argument("folder", type=Path)
parser.add_argument("--zone", required=True, type=ZoneInfo)
parser.add_argument("--media", type=Path, help="Tenant-approved Django media root")
args = parser.parse_args()
if not re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9-]*", args.schema) or args.schema == "public":
    parser.error("Expected a single tenant schema")
tables = json.loads(Path(__file__).with_name("tables.json").read_text())
intervals = {"work_correction", "extra_work", "duration"}
args.folder.mkdir(mode=0o700, exist_ok=False)

media_fields = {
    "equipment_locationdocument": ["file"],
    "equipment_equipmentdocument": ["file"],
    "order_order": ["workorder_location"],
    "order_orderdocument": ["file"],
    "mobile_assignedorderdocument": ["document"],
    "mobile_assignedorderworkorder": ["signature_customer", "signature_user", "signature_engineer"],
}


missing = set()


def copy_media(key):
    # The operator supplies a frozen tenant-only tree. Never follow symlinks.
    if not key:
        return
    parts = key.split("/")
    if any(part in ("", ".", "..") for part in parts) or ":" in key or chr(92) in key:
        raise ValueError("Unsafe media path")
    source = args.media
    for part in parts:
        source = source / part
        if source.is_symlink():
            raise ValueError("Media symlink")
    if not source.is_file():
        missing.add(key)
        return
    target = args.folder / "files" / key
    if not target.exists():
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with source.open("rb") as src, target.open("xb") as dest:
            shutil.copyfileobj(src, dest)


with psycopg.connect("") as conn:
    conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
    conn.execute("SET LOCAL DateStyle TO 'ISO, YMD'")
    conn.execute("SET LOCAL TIME ZONE 'UTC'")
    conn.execute("SET LOCAL search_path TO pg_catalog")
    tenant = conn.execute(
        "SELECT member_id, (current_timestamp at time zone %s)::date "
        "FROM public.member_tenant WHERE schema_name=%s", (str(args.zone), args.schema)
    ).fetchone()
    if not tenant:
        raise ValueError("Unknown schema")
    counts = {}
    for table, fields in tables.items():
        projection = []
        for field in ["id", *fields.split()]:
            column = sql.Identifier("t", field)
            if field in intervals or field.endswith("_duration"):
                column = sql.SQL("extract(epoch from {})").format(column)
            projection.extend([sql.Literal(field), sql.SQL("{}::text").format(column)])
        if table == "partner_partner":
            projection.extend([sql.Literal("peer_name"), sql.SQL(
                "(select name from public.member_member where id=t.partner_id)")])
        query = sql.SQL("SELECT json_build_object({})::text FROM {} AS t ORDER BY t.id").format(
            sql.SQL(", ").join(projection), sql.Identifier(args.schema, table))
        counts[table] = 0
        with conn.cursor(name="source_rows") as cursor, (args.folder / (table + ".ndjson")).open(
                "x", encoding="utf-8") as stream:
            cursor.execute(query)
            for (line,) in cursor:
                stream.write(line + "\n")
                counts[table] += 1
                if args.media and table in media_fields:
                    row = json.loads(line)
                    for key in media_fields[table]:
                        copy_media(row[key])
    # Written last. An interrupted snapshot is never importable.
    manifest = dict(version=1, member=str(tenant[0]), schema=args.schema, year=tenant[1].year, day=str(tenant[1]),
                    zone=str(args.zone), counts=counts, missing=sorted(missing))
    (args.folder / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
if missing:
    print(f"{len(missing)} referenced files are not in the media folder. See the manifest's missing list.")

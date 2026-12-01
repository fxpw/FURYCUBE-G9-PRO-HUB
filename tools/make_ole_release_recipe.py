"""Make the release recipe from the official updater and an emulated OLE build."""

import argparse
import base64
import hashlib
import json
from pathlib import Path


SOURCE_SHA256 = "558031de581d5ba2317abd367c793776def812f4ec7eff6cff86850658748be4"
WINDOW = 8


def write_fixtures(folder):
    folder.mkdir()
    frames = bytearray(480 * 11)
    for level in range(11):
        for y in range(6, 22):
            for x in range(16, 100):
                border = x in (16, 96) and 7 <= y <= 20
                cap = x >= 97 and 11 <= y <= 16
                horizontal = y in (6, 21) and x < 97
                segment = x - 20
                fill = 9 <= y <= 18 and 0 <= segment < 7 * level and segment % 7 < 5
                if border or cap or horizontal or fill:
                    frames[level * 480 + (y // 8) * 120 + x] |= 1 << (y % 8)
    (folder / "release-snapshot.frames").write_bytes(frames)
    (folder / "base.bin").write_bytes(bytes(480))
    (folder / "target.bin").write_bytes(bytes(21) + bytes((60, 66)) + bytes(457))


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def make_recipe(source, candidate):
    locations = {}
    for offset in range(0, len(source) - WINDOW + 1, 4):
        key = source[offset:offset + WINDOW]
        matches = locations.setdefault(key, [])
        if len(matches) < 4:
            matches.append(offset)

    def match_length(start, position):
        size = min(len(source) - start, len(candidate) - position)
        length = WINDOW
        while (length + 4096 <= size
               and source[start + length:start + length + 4096] == candidate[position + length:position + length + 4096]):
            length += 4096
        while length < size and source[start + length] == candidate[position + length]:
            length += 1
        return length

    steps = []
    literal = position = 0
    expected_offset = 0
    while position + WINDOW <= len(candidate):
        key = candidate[position:position + WINDOW]
        matches = [
            offset for offset in (expected_offset, position)
            if source[offset:offset + WINDOW] == key
        ] + locations.get(key, [])
        if not matches:
            position += 1
            expected_offset += 1
            continue
        length, start = max((match_length(offset, position), offset) for offset in matches)
        # A match away from the original alignment may start inside a pending literal.
        while position > literal and start > 0 and source[start - 1] == candidate[position - 1]:
            start -= 1
            position -= 1
            length += 1
        if position > literal:
            steps.append({"literal": base64.b64encode(candidate[literal:position]).decode("ascii")})
        steps.append({"copy": start, "length": length})
        position += length
        literal = position
        expected_offset = start + length
    if literal < len(candidate):
        steps.append({"literal": base64.b64encode(candidate[literal:]).decode("ascii")})
    return steps


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path, nargs="?")
    parser.add_argument("candidate", type=Path, nargs="?")
    parser.add_argument("output", type=Path, nargs="?")
    parser.add_argument("--fixtures", type=Path, help="Write the neutral battery layout and radio test frames.")
    args = parser.parse_args()
    if args.fixtures and not any((args.original, args.candidate, args.output)):
        write_fixtures(args.fixtures)
        return
    if args.fixtures or not all((args.original, args.candidate, args.output)):
        parser.error("Provide --fixtures, or the original, candidate and output paths.")
    source, candidate = args.original.read_bytes(), args.candidate.read_bytes()
    if sha256(source) != SOURCE_SHA256 or args.candidate.suffix != ".disabled":
        raise ValueError("Expected the official updater and a disabled candidate.")
    manifest = json.loads(args.candidate.with_name("manifest.json").read_text())
    proof = json.loads(args.candidate.with_name("updater-emulation.json").read_text())
    if (manifest["layout"]["version_report_marker"] != "OLE"
            or proof["status"] != "OFFLINE_PACKAGE_CHECKED"
            or proof["package"]["updater_sha256"] != sha256(candidate)
            or proof["transfer"]["program_pages"] != 34):
        raise ValueError("Expected a candidate that passed OLE updater emulation.")
    steps = make_recipe(source, candidate)
    rebuilt = b"".join(
        source[step["copy"]:step["copy"] + step["length"]]
        if "copy" in step else base64.b64decode(step["literal"]) for step in steps
    )
    literal_size = sum(len(base64.b64decode(step["literal"])) for step in steps if "literal" in step)
    if rebuilt != candidate:
        raise ValueError("Recipe must exactly reproduce the candidate.")
    if literal_size > 24576:
        raise ValueError(f"Recipe has {literal_size} literal bytes, beyond the 24 KiB budget.")
    recipe = dict(version=1, sourceSha256=SOURCE_SHA256, sourceSize=len(source),
                  outputSha256=sha256(candidate), outputSize=len(candidate), steps=steps)
    args.output.write_text(json.dumps(recipe, separators=(",", ":")) + "\n", encoding="ascii")
    print(f"{len(steps)} steps, {literal_size} literal bytes, output SHA-256 {recipe['outputSha256']}")


if __name__ == "__main__":
    main()

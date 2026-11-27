"""Measure the field artwork and derive ground-aligned home poses from the bundled originals."""

import base64
import json
import math
from pathlib import Path

from PIL import Image, ImageSequence

from battle.families import reachable

# Upright frames from the source idle loops clear the door and controls when
# the full wingspan would make the partner too small on a narrow screen.
# Values are (zero-based frame, horizontal reflection, banking angle in degrees).
COMPACT = {
    41: (2, False, 0),
    42: (4, False, 0),
    74: (22, True, 8),
    75: (4, False, 12),
    89: (0, True, 0),
    102: (3, False, 0),
    142: (1, False, 0),
    145: (3, False, 8),
    146: (0, False, 0),
    169: (14, False, 0),
}


def field_pose(frame, mirror, degrees):
    image = frame.convert("RGBA")
    image = image.crop(image.getchannel("A").getbbox())
    if mirror:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if not degrees:
        return image
    # Three reversible integer shears bank a pose without blending, adding or
    # dropping any artwork pixels. A small tilt opens space for a wing or fist.
    angle = math.radians(degrees)
    half_tangent, sine = math.tan(angle / 2), math.sin(angle)
    pixels = {}
    for y in range(image.height):
        for x in range(image.width):
            color = image.getpixel((x, y))
            if color[3]:
                dx, dy = x - image.width // 2, y - image.height // 2
                dx -= round(dy * half_tangent)
                dy += round(dx * sine)
                dx -= round(dy * half_tangent)
                pixels[dx, dy] = color
    left, top = min(x for x, y in pixels), min(y for x, y in pixels)
    width, height = max(x for x, y in pixels) - left + 1, max(y for x, y in pixels) - top + 1
    pose = Image.new("RGBA", (width, height))
    for (x, y), color in pixels.items():
        pose.putpixel((x - left, y - top), color)
    return pose


def measure_fronts(assets, files):
    """Union the nontransparent pixels of every composited frame, including GIF disposal."""
    manifest = {}
    grounded = {}
    partners = set(reachable())
    output = assets / "sprites/grounded"
    output.mkdir(exist_ok=True)
    profiles = {}
    for pose in ("front", "animated"):
        names = [name for name in files if name.startswith(f"sprites/{pose}/")]
        boxes = {}
        for name in sorted(names, key=lambda name: int(Path(name).stem)):
            number = Path(name).stem
            with Image.open(assets / name) as sprite:
                bounds = []
                union = Image.new("L", sprite.size) if int(number) in partners else None
                for frame in ImageSequence.Iterator(sprite):
                    alpha = frame.convert("RGBA").getchannel("A")
                    if box := alpha.getbbox():
                        bounds.append(box)
                        if union is not None:
                            union.paste(255, mask=alpha)
            if not bounds:
                raise ValueError(f"Empty sprite: {name}")
            left, top = min(b[0] for b in bounds), min(b[1] for b in bounds)
            width = max(b[2] for b in bounds) - left
            boxes[number] = [left, top, width, max(b[3] for b in bounds) - top]
            if pose == "animated":
                minimum = min(b[3] - b[1] for b in bounds)
                boxes[number].append(minimum)
            if union is not None:
                profiles[f"{pose}/{number}"] = right_edge(
                    union.crop((left, top, left + width, top + boxes[number][3]))
                )
            if pose == "animated" and int(number) in partners and len({b[3] for b in bounds}) > 1:
                # Some original idle loops move the entire creature off the ground.
                # Preserve their palette, poses and timing on a common baseline.
                height = max(b[3] - b[1] for b in bounds)
                frames, durations = [], []
                with Image.open(assets / name) as sprite:
                    for frame in ImageSequence.Iterator(sprite):
                        rgba = frame.convert("RGBA")
                        canvas = Image.new("RGBA", (width, height))
                        box = rgba.getchannel("A").getbbox()
                        if box:
                            canvas.paste(rgba.crop(box), (box[0] - left, height - box[3] + box[1]))
                        frames.append(canvas)
                        durations.append(frame.info.get("duration", 100))
                frames[0].save(
                    output / f"{number}.webp",
                    save_all=True,
                    append_images=frames[1:],
                    duration=durations,
                    loop=0,
                    lossless=True,
                    method=0,
                )
                grounded[number] = [0, 0, width, height, minimum]
                mask = Image.new("L", (width, height))
                for canvas in frames:
                    mask.paste(255, mask=canvas.getchannel("A"))
                profiles[f"grounded/{number}"] = right_edge(mask)
        manifest[pose] = boxes
    compact = {}
    portrait_dir = assets / "sprites/compact"
    portrait_dir.mkdir(exist_ok=True)
    for n, (index, mirror, degrees) in COMPACT.items():
        if n not in partners:
            continue
        with Image.open(assets / f"sprites/animated/{n}.gif") as gif:
            gif.seek(index)
            portrait = field_pose(gif, mirror, degrees)
        portrait.save(portrait_dir / f"{n}.png", optimize=True)
        compact[str(n)] = [0, 0, portrait.width, portrait.height]
        profiles[f"compact/{n}"] = right_edge(portrait.getchannel("A"))
    manifest["compact"] = compact
    manifest["grounded"] = grounded
    manifest["edge"] = profiles
    # Keep each species on its own line so artwork updates produce readable diffs.
    sections = [
        f'  "{pose}": {{\n'
        + ",\n".join(f'    "{n}": {json.dumps(box)}' for n, box in boxes.items())
        + "\n  }"
        for pose, boxes in manifest.items()
    ]
    (assets / "sprites/bounds.json").write_text("{\n" + ",\n".join(sections) + "\n}\n", encoding="utf8")
    # These two directories are entirely generated. Retire poses removed from the active pool.
    for folder, extension, active in [(output, ".webp", grounded), (portrait_dir, ".png", compact)]:
        for item in folder.glob("*" + extension):
            if item.stem.isdecimal() and item.stem not in active:
                item.unlink()
    return [output / f"{n}.webp" for n in grounded] + [portrait_dir / f"{n}.png" for n in compact]


def right_edge(mask):
    """Rightmost opaque edge on each native row, for the door and emblem sightlines."""
    edges = []
    for y in range(mask.height):
        bounds = mask.crop((0, y, mask.width, y + 1)).getbbox()
        edges.append(bounds[2] if bounds else 0)
    return base64.b64encode(bytes(edges)).decode("ascii")

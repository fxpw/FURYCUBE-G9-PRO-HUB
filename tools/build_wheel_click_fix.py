"""Reproduce and package the OLE wheel release fix offline.

Run the original Thumb wheel and button handlers with synthetic encoder events.
The countdown, encoder pins and hardware wake are simulated. The builder never
starts the updater or accesses hardware.
"""

from argparse import ArgumentParser
import json
from pathlib import Path
import struct

import pefile
from unicorn.arm_const import UC_ARM_REG_LR, UC_ARM_REG_PC, UC_ARM_REG_R0

from build_oled_candidate import cms, decode_resource, sha
from check_firmware_header import seal_header, validate_header
from emulate_screen_key import Fixture, IMAGE_BASE, KEY_TABLE
from emulate_updater_prepare import run_prepare
from emulate_updater_transfer import run, transfer_bounds
from ol9_updater_package import resources
from verify_firmware_candidate import resource


OLE_SHA256 = 'd4b8575f7efc58fd519890c232619b1c12ea036c59d0e2206ea3505dd71bebf9'
WHEEL_HANDLER = 0x2A964
WHEEL_COUNTDOWN = 0x400AB7
WHEEL_EVENT = 0x400B9D
PENDING_SLOT = 0x400B9E
BUTTONS = 0x400B96
WHEEL_DELTA = 0x400B97
BUTTON_PRESS = 0x3236C
BUTTON_RELEASE = 0x320D2
WHEEL_UP = 16
WHEEL_DOWN = 17

# The action byte still controls whether the release path is used. Pass the
# pending slot to the button dispatcher, which looks up the action itself.
PATCHES = (
    (0x2A984, b'\x31\x78', b'\x30\x78'),  # ldrb r0,[r6]
    (0x2A986, b'\x10\x29', b'\x10\x28'),  # cmp r0,#16
    (0x2A994, b'\x31\x78', b'\x30\x78'),  # ldrb r0,[r6]
    (0x2A996, b'\x11\x29', b'\x11\x28'),  # cmp r0,#17
)


class WheelFixture(Fixture):
    def __init__(self, image, wheel_action):
        super().__init__(None)
        self.uc.mem_write(IMAGE_BASE, image)
        self.set8(KEY_TABLE, 2)  # Ordinary left button stays bound to left click.
        for slot in (WHEEL_UP, WHEEL_DOWN):
            self.set8(KEY_TABLE + 3 * slot, wheel_action)
        self.button_calls = []

    def hook(self, uc, address, size, context):
        if address == 0x2A94C:  # GPIO encoder sample in the idle state.
            uc.reg_write(UC_ARM_REG_R0, 0)
        elif address != 0x34AF8:  # Hardware wake after a detent.
            if address in (BUTTON_PRESS, BUTTON_RELEASE):
                self.button_calls.append((address, uc.reg_read(UC_ARM_REG_R0)))
            return super().hook(uc, address, size, context)
        uc.reg_write(UC_ARM_REG_PC, uc.reg_read(UC_ARM_REG_LR))

    def detent(self, slot):
        self.set8(WHEEL_EVENT, {WHEEL_UP: 0x81, WHEEL_DOWN: 0x83}[slot])
        self.run(WHEEL_HANDLER)
        assert self.get8(PENDING_SLOT) == slot
        assert self.get8(WHEEL_COUNTDOWN) == 15

    def expire(self):
        buttons_before_release = self.get8(BUTTONS)
        for countdown in (14, 13):
            self.set8(WHEEL_COUNTDOWN, countdown)
            self.run(WHEEL_HANDLER)
            assert self.get8(BUTTONS) == buttons_before_release
        self.set8(WHEEL_COUNTDOWN, 12)
        self.run(WHEEL_HANDLER)
        assert self.get8(PENDING_SLOT) == 0


def verify_wheel(original, candidate):
    right_held = 2
    for slots in ((WHEEL_UP,), (WHEEL_DOWN,), (WHEEL_UP, WHEEL_DOWN),
                  (WHEEL_DOWN, WHEEL_UP), (WHEEL_UP, WHEEL_UP)):
        for image, patched in ((original, False), (candidate, True)):
            fixture = WheelFixture(image, wheel_action=2)
            fixture.set8(BUTTONS, right_held)
            for slot in slots:
                fixture.detent(slot)
                assert fixture.get8(BUTTONS) == right_held | 1
            fixture.expire()
            expected_slot = slots[-1] if patched else 2
            expected_calls = [(BUTTON_PRESS, slot) for slot in slots]
            expected_calls.append((BUTTON_RELEASE, expected_slot))
            assert fixture.button_calls == expected_calls, fixture.button_calls
            assert fixture.get8(BUTTONS) == (right_held if patched else right_held | 1)

    for slot, delta in ((WHEEL_UP, 1), (WHEEL_DOWN, 0xFF)):
        for image in (original, candidate):
            fixture = WheelFixture(image, wheel_action=0)
            fixture.detent(slot)
            fixture.expire()
            assert fixture.get8(WHEEL_DELTA) == delta
            assert fixture.get8(BUTTONS) == 0 and not fixture.button_calls
            fixture.uc.reg_write(UC_ARM_REG_R0, 0)
            fixture.run(BUTTON_PRESS)
            assert fixture.get8(BUTTONS) == 1
            fixture.uc.reg_write(UC_ARM_REG_R0, 0)
            fixture.run(BUTTON_RELEASE)
            assert fixture.get8(BUTTONS) == 0


def patch_resource(original, image, blocks, padding):
    candidate = bytearray(image)
    for address, before, after in PATCHES:
        offset = address - IMAGE_BASE
        assert candidate[offset:offset + 2] == before
        candidate[offset:offset + 2] = after

    packed = bytearray(original[:16])
    for index, block in enumerate(blocks):
        offset = 16 + index * 32
        data = candidate[offset:offset + 32]
        packed.extend(block if data == block[:32] else data + struct.pack('>H', cms(data)))
    packed.extend(padding)
    packed = seal_header(packed)
    assert len(packed) == len(original)
    actual, new_blocks, new_padding = decode_resource(packed)
    assert actual[16:] == candidate[16:] and new_padding == padding
    assert len(new_blocks) == len(blocks)
    return packed, actual


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('ole_updater', type=Path)
    parser.add_argument('output_dir', type=Path, help='New directory for the disabled updater and checks')
    args = parser.parse_args()
    updater = args.ole_updater.read_bytes()
    assert sha(updater) == OLE_SHA256, 'Expected the validated OLE release updater'
    original = resource(pefile.PE(data=updater))
    validate_header(original)
    original_image, blocks, padding = decode_resource(original)
    packed, candidate_image = patch_resource(original, original_image, blocks, padding)
    verify_wheel(original_image, candidate_image)

    offset = updater.find(original)
    assert offset >= 0 and updater.find(original, offset + 1) == -1
    candidate = updater[:offset] + packed + updater[offset + len(original):]
    original_resources = resources(updater)
    original_resources[('BIN', 129, 2052)] = packed
    assert resources(candidate) == original_resources

    prepared, copy = run_prepare(candidate, packed)
    assert copy['overread_bytes'] == 0 and copy['padding_ff']
    assert len(prepared) == 0x22000 and prepared[:len(packed)] == packed
    transfer = run('normal', len(prepared), image_bytes=candidate, payload_data=prepared,
                   allow_reloc_growth=True)
    bounds = transfer_bounds(transfer, len(prepared), bounded_erases=True)
    assert bounds['program_pages'] == 34 and bounds['host_result'] == 4

    report = dict(physical_validated=False, return_updater_sha256=OLE_SHA256,
                  candidate_updater_sha256=sha(candidate), candidate_resource_sha256=sha(packed),
                  layout={'version_report_marker': 'OLE'},
                  patches=[hex(address) for address, _, _ in PATCHES],
                  thumb_checks=['stock sticks in both directions', 'candidate releases both directions',
                                'repeated and mixed detents release', 'right button remains held',
                                'default scroll and physical left click behave as before'],
                  copy=copy, transfer=bounds)
    args.output_dir.mkdir()
    (args.output_dir / 'Update.exe.disabled').write_bytes(candidate)
    (args.output_dir / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
    proof = dict(status='OFFLINE_PACKAGE_CHECKED',
                 package=dict(updater_sha256=report['candidate_updater_sha256'],
                              resource_sha256=report['candidate_resource_sha256']),
                 copy=copy, transfer=bounds)
    (args.output_dir / 'updater-emulation.json').write_text(json.dumps(proof, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Assertions are required.')
    main()

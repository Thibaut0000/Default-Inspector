from pathlib import Path

from inspector.data import Sample, hold_out


def test_hold_out_is_disjoint_and_made_of_runs():
    samples = [Sample(Path(f"{i:04}.JPG"), None) for i in reversed(range(900))]
    memory, calibration = hold_out(samples)
    assert len(calibration) == 90 and len(memory) == 810
    assert not set(memory) & set(calibration)
    numbers = [int(s.image.stem) for s in calibration]
    breaks = sum(b != a + 1 for a, b in zip(numbers, numbers[1:], strict=False))
    assert breaks <= 4

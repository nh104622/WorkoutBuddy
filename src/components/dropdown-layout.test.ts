import { describe, expect, it } from 'vitest';

import { getDropdownLayout } from './dropdown-layout';

describe('dropdown positioning', () => {
  const viewport = { width: 400, height: 800 };

  it('opens beneath the anchor when there is room', () => {
    expect(getDropdownLayout({ x: 20, y: 120, width: 150, height: 50 }, viewport, 288, 120, 24, 20))
      .toEqual({ left: 20, top: 170, width: 150, height: 288 });
  });

  it('opens above the anchor near the bottom and stays within the screen width', () => {
    expect(getDropdownLayout({ x: 300, y: 700, width: 90, height: 50 }, viewport, 288, 120, 24, 20))
      .toEqual({ left: 272, top: 412, width: 120, height: 288 });
  });

  it('shrinks the menu to the space available without crossing the safe area', () => {
    expect(getDropdownLayout({ x: 10, y: 250, width: 120, height: 50 }, { width: 320, height: 500 }, 320, 120, 24, 20))
      .toEqual({ left: 10, top: 32, width: 120, height: 218 });
  });

  it('keeps the menu on screen if the keyboard moves the anchor outside the viewport', () => {
    expect(getDropdownLayout({ x: 20, y: 680, width: 200, height: 50 }, { width: 400, height: 500 }, 320, 120, 24, 20))
      .toEqual({ left: 20, top: 152, width: 200, height: 320 });
  });
});

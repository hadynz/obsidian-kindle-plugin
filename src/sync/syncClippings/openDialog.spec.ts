/** @jest-environment jsdom */
import { openDialog } from './openDialog';

const picker = jest.fn();
beforeEach(() => {
  picker.mockReset();
  Object.defineProperty(window, 'createEl', {
    configurable: true,
    value: (tag: string) => document.createElement(tag),
  });
  Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: picker });
});
afterEach(() => {
  Reflect.deleteProperty(window, 'createEl');
  Reflect.deleteProperty(window, 'showOpenFilePicker');
  jest.restoreAllMocks();
});

it('gets a snapshot and a handle for the selected text file', async () => {
  const file = new File(['passage'], 'My Clippings.txt');
  const handle = { getFile: jest.fn().mockResolvedValue(file) };
  picker.mockResolvedValue([handle]);
  expect(await openDialog(true)).toEqual({ file, handle });
  expect(picker).toHaveBeenCalledWith({
    types: [{ description: 'Text file', accept: { 'text/plain': ['.txt'] } }],
    excludeAcceptAllOption: true,
  });
});

it('does not reopen a second picker on cancel', async () => {
  const click = jest.spyOn(HTMLInputElement.prototype, 'click');
  picker.mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
  expect(await openDialog(true)).toBeUndefined();
  expect(click).not.toHaveBeenCalled();
});

it.each(['disabled', 'unavailable', 'blocked'])(
  'uses a single file input when remembering is %s',
  async (reason) => {
    if (reason === 'unavailable') Reflect.deleteProperty(window, 'showOpenFilePicker');
    if (reason === 'blocked')
      picker.mockRejectedValue(new DOMException('Blocked', 'SecurityError'));
    const file = new File(['text'], 'clippings.txt');
    jest
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(function (this: HTMLInputElement) {
        expect(this.type).toBe('file');
        expect(this.accept).toBe('.txt');
        expect(this.multiple).toBe(false);
        Object.defineProperty(this, 'files', { value: [file] });
        this.dispatchEvent(new Event('change'));
      });
    expect(await openDialog(reason !== 'disabled')).toEqual({ file });
    expect(picker).toHaveBeenCalledTimes(reason === 'blocked' ? 1 : 0);
  }
);

it('returns no selection when the one-time file picker closes', async () => {
  jest
    .spyOn(HTMLInputElement.prototype, 'click')
    .mockImplementation(function (this: HTMLInputElement) {
      this.dispatchEvent(new Event('cancel'));
    });
  expect(await openDialog(false)).toBeUndefined();
});

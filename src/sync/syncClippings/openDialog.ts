import type { ClippingsHandle } from '~/store/clippingsFile';

type Selection = { file: File; handle?: ClippingsHandle };
type FilePicker = {
  showOpenFilePicker?: (options: {
    types: { description: string; accept: Record<string, string[]> }[];
    excludeAcceptAllOption: boolean;
  }) => Promise<ClippingsHandle[]>;
};

// A one-off import never needs a persistent capability.
function chooseOnce(): Promise<Selection | undefined> {
  return new Promise((resolve) => {
    const input = createEl('input');
    input.type = 'file';
    input.accept = '.txt';
    input.addEventListener('cancel', () => resolve(undefined));
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file && { file });
    };
    input.click();
  });
}

export async function openDialog(remember: boolean): Promise<Selection | undefined> {
  const picker = window as Window & FilePicker;
  if (!remember || !picker.showOpenFilePicker) return chooseOnce();
  let handle: ClippingsHandle | undefined;
  try {
    [handle] = await picker.showOpenFilePicker({
      types: [{ description: 'Text file', accept: { 'text/plain': ['.txt'] } }],
      excludeAcceptAllOption: true,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return;
    // Some desktop environments expose the API but disable its use.
    return chooseOnce();
  }
  if (!handle) return;
  return { file: await handle.getFile(), handle };
}

export async function reopen(handle: ClippingsHandle): Promise<File | undefined> {
  const read = { mode: 'read' } as const;
  try {
    let permission = await handle.queryPermission(read);
    if (permission === 'prompt') permission = await handle.requestPermission(read);
    if (permission === 'granted') return await handle.getFile();
  } catch {
    // A disconnected Kindle or a moved file needs a fresh selection.
  }
}

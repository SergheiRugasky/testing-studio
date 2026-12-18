type PickerWindow = Window & {
  showDirectoryPicker?: (options: {mode: 'readwrite'; id: string}) => Promise<FileSystemDirectoryHandle>;
};

export function browserPickerAvailable(): boolean {
  return typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export function pickDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) throw new Error('Use Chrome or Edge, or enter an approved absolute path.');
  return picker.call(window, {mode: 'readwrite', id: 'testing-studio-output'});
}

export async function assertNewDirectory(parent: FileSystemDirectoryHandle, id: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(id)) throw new Error('Invalid run ID.');
  try {
    await parent.getDirectoryHandle(id);
    throw new Error('Output already exists. Choose another destination.');
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
  }
}

export async function deliverProject(parent: FileSystemDirectoryHandle, id: string, files: Record<string,string>): Promise<void> {
  const entries = Object.entries(files);
  if (!entries.length || entries.some(([name,content]) =>
    typeof content !== 'string' || name.split('/').some(part => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(part)))) {
    throw new Error('Invalid project files.');
  }
  await assertNewDirectory(parent,id);
  const output = await parent.getDirectoryHandle(id,{create:true});
  for (const [name, content] of entries) {
    const parts = name.split('/');
    const file = parts.pop()!;
    let folder = output;
    for (const part of parts) folder = await folder.getDirectoryHandle(part,{create:true});
    try {
      await folder.getFileHandle(file);
      throw new Error('Output file already exists: '+name);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
    }
    const writable = await (await folder.getFileHandle(file,{create:true})).createWritable();
    try { await writable.write(content); await writable.close(); }
    catch (error) { await writable.abort().catch(()=>undefined); throw error; }
  }
}

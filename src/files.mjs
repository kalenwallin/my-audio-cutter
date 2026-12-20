import { extension, formats } from "./audio.mjs";
let request = 0;
const waiting = new Map();
function native(info) {
  window.reply ??= (r) => {
    const w = waiting.get(r.id);
    waiting.delete(r.id);
    if (w) r.error ? w.reject(Error(r.error)) : w.resolve(r.value);
  };
  return new Promise((resolve, reject) => {
    const id = ++request;
    waiting.set(id, { resolve, reject });
    window.ReactNativeWebView.postMessage(JSON.stringify({ ...info, id }));
  });
}
async function api(info, file) {
  const form = new FormData();
  form.append("info", JSON.stringify(info));
  if (file) form.append("file", file);
  const r = await fetch("/audio-api", {
    method: "POST",
    body: form,
    headers: { "X-Cutter": "1" },
  });
  if (!r.ok) throw Error(await r.text());
  return r;
}
// Android keeps the opened track in its cache. Read it back in chunks.
export async function cached(size) {
  const data = new Uint8Array(size);
  for (let offset = 0; offset < size;) {
    const chunk = atob(await native({ op: "chunk", offset }));
    for (let i = 0; i < chunk.length; i++) data[offset++] = chunk.charCodeAt(i);
  }
  return data.buffer;
}
// Android only. Drafts don't need a reply, so they skip the request queue.
export function saveDraft(draft) {
  window.ReactNativeWebView.postMessage(
    JSON.stringify({ op: "draft", draft: draft && JSON.stringify(draft) }),
  );
}
export async function findDraft() {
  try {
    const saved = await native({ op: "restore" });
    if (!saved) return;
    const draft = JSON.parse(saved.draft);
    if (draft.size !== saved.size) throw Error("The draft is for another file");
    const { path, size, replace } = saved;
    return { draft, file: { name: draft.name, path, size, replace } };
  } catch {
    saveDraft(null);
  }
}
export const listPhone = async () => (await api({ op: "list" })).json();
export async function openFile(mobile, row) {
  if (mobile) {
    const f = await native({ op: "open" });
    if (!f) return;
    return { ...f, data: await cached(f.size), replace: true };
  }
  if (row)
    return {
      ...row,
      data: await (await api({ op: "open", id: row.id })).arrayBuffer(),
      replace: true,
    };
  let handle, file;
  if (window.showOpenFilePicker) {
    [handle] = await showOpenFilePicker({
      types: [
        {
          description: "Audio",
          accept: { "audio/*": Object.keys(formats).map((k) => "." + k) },
        },
      ],
    });
    file = await handle.getFile();
  } else {
    file = await new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "audio/*";
      input.onchange = () => resolve(input.files[0]);
      input.oncancel = () => resolve();
      input.click();
    });
    if (!file) return;
  }
  return {
    name: file.name,
    file,
    handle,
    data: await file.arrayBuffer(),
    replace: !!handle,
  };
}
export async function saveFile(mobile, f, blocks, ext, replace) {
  const info = { op: "save", blocks, ext, replace };
  if (mobile) return (await native(info)) ? "Saved on Android" : null;
  if (f.id)
    return "Saved to " + (await (await api({ ...info, id: f.id })).text());
  const suggestedName = f.name.replace(/\.[^.]+$/, "") + " (cut)." + ext;
  let target;
  if (replace) {
    target = f.handle;
    if ((await target.requestPermission({ mode: "readwrite" })) !== "granted")
      throw Error("Write access declined");
  } else if (window.showSaveFilePicker) {
    target = await showSaveFilePicker({
      suggestedName,
      types: [
        {
          description: ext.toUpperCase(),
          accept: { [formats[ext][0]]: ["." + ext] },
        },
      ],
    });
    if (f.handle && (await target.isSameEntry(f.handle)))
      throw Error("Choose another name or use Replace");
    if (extension(target.name) !== ext)
      throw Error("Use the ." + ext + " extension");
  }
  const blob = await (await api(info, f.file)).blob();
  if (target) {
    if (replace) {
      const current = await target.getFile();
      if (
        current.size !== f.file.size ||
        current.lastModified !== f.file.lastModified
      )
        throw Error("File changed. Reopen it first.");
    }
    const stream = await target.createWritable();
    await stream.write(blob);
    await stream.close();
    return "Saved " + target.name;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = suggestedName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "Download started";
}

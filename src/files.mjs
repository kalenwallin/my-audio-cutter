import { extension, formats } from "./audio.mjs";
let request = 0;
function native(info) {
  return new Promise((resolve, reject) => {
    const id = ++request;
    window.reply = (r) => {
      if (r.id === id) r.error ? reject(Error(r.error)) : resolve(r.value);
    };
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
export const listPhone = async () => (await api({ op: "list" })).json();
export async function openFile(mobile, row) {
  if (mobile) {
    const f = await native({ op: "open" });
    if (!f) return;
    const data = new Uint8Array(f.size);
    for (let offset = 0; offset < data.length;) {
      const chunk = atob(await native({ op: "chunk", offset }));
      for (let i = 0; i < chunk.length; i++)
        data[offset++] = chunk.charCodeAt(i);
    }
    return { ...f, data: data.buffer, replace: true };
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

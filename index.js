import React, { useRef } from "react";
import { registerRootComponent, requireNativeModule } from "expo";
import { WebView } from "react-native-webview";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { FFmpegKit, ReturnCode } from "@wekor/ffmpeg-kit-react-native";
import { formats, extension, renderArgs } from "./src/audio.mjs";
import html from "./editor.generated";
const docs = requireNativeModule("CutterDocuments");
const source = { html, baseUrl: "https://cutter.invalid/" };
function App() {
  const web = useRef(null),
    file = useRef(null);
  async function message(event) {
    const { op, id, ext, blocks, replace, offset, draft } = JSON.parse(
      event.nativeEvent.data,
    );
    const respond = (value, error) =>
      web.current?.injectJavaScript(
        "window.reply(" + JSON.stringify({ id, value, error }) + ");true;",
      );
    try {
      if (op === "open") {
        const picked = await docs.open();
        if (picked) file.current = picked;
        respond(picked);
      } else if (op === "restore") {
        const saved = await docs.restore();
        if (saved)
          file.current = {
            path: saved.path,
            name: JSON.parse(saved.draft).name,
          };
        respond(saved);
      } else if (op === "draft") await docs.draft(draft);
      else if (op === "chunk") respond(await docs.chunk(offset));
      else if (op === "save") {
        const { path, name } = file.current;
        if (replace && extension(name) !== ext) throw Error("Format mismatch");
        const output = path + ".edited." + ext;
        const session = await FFmpegKit.executeWithArguments(
          renderArgs(path, output, blocks, ext),
        );
        if (!ReturnCode.isSuccess(await session.getReturnCode()))
          throw Error("Cannot encode this track. Try WAV.");
        respond(
          await docs.save(
            output,
            name.replace(/\.[^.]+$/, "") + " (cut)." + ext,
            formats[ext][0],
            replace,
          ),
        );
      }
    } catch (e) {
      respond(null, e.message);
    }
  }
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#101312" }}>
        <WebView
          ref={web}
          style={{ backgroundColor: "#101312" }}
          source={source}
          onMessage={message}
          onShouldStartLoadWithRequest={(r) =>
            r.url === source.baseUrl || r.url === "about:blank"
          }
          mediaPlaybackRequiresUserAction={false}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
registerRootComponent(App);

const { withAppBuildGradle } = require("expo/config-plugins");
// The audio AAR references libc++ symbols without declaring the dependency.
module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes("fixAudioLink"))
      c.modResults.contents += `
tasks.configureEach { task ->
  if (task.name.matches("merge.*NativeLibs")) {
    task.inputs.property("fixAudioLink", 1)
    task.doLast {
      task.outputs.files.asFileTree.matching { include "**/libavcodec.so" }.each { lib ->
        def copy = new File(lib.parentFile, "patched.tmp")
        java.nio.file.Files.copy(lib.toPath(), copy.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        def proc = ["patchelf","--page-size","16384","--add-needed","libc++_shared.so",copy.absolutePath].execute()
        def error = proc.err.text
        if (proc.waitFor()!=0) throw new GradleException(error)
        java.nio.file.Files.move(copy.toPath(), lib.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING)
      }
    }
  }
}
`;
    return c;
  });

# Ink Extras

独立的 Obsidian 桌面插件，配合 Handwriting 1.5.5 在原生 PDF 视图中使用。无需重编译 Handwriting。此目录独立安装，未改动上游代码。

把 main.js、manifest.json、styles.css 放进库内 .obsidian/plugins/ink-extras/，重新加载 Obsidian 后在第三方插件中启用 Ink Extras。

在 PDF 右上角点击形状按钮，或从命令面板运行「Ink Extras: PDF 文字与图形」。选择文字后点页面打字，Enter 保存，Shift+Enter 换行，Esc 取消编辑。点已有文字重写。矩形、箭头、正圆和椭圆均可拖画，正圆以拖动框短边为直径。字号和颜色应用到新批注。移动工具拖动对象，橡皮删除本插件的对象，撤销仅作用于本次视图内的新增工具。关闭工具条恢复手写。

数据按文件路径和页码保存在此插件的 data.json 中。请一起备份。不会改写原 PDF，也不会进入 Handwriting 导出。替换同名文件、外部移动文件、旋转或重排页面可能导致批注错位。请不要同时在多个窗口编辑同一份文件。

开发测试需安装 playwright-core 并使用本机 Chrome，在本目录运行 node smoke.cjs。测试模拟 Obsidian 接口，不涵盖真实桌面插件间的事件冲突。
1.0.1 支持透明自适应输入框、点擦和拖擦。工具栏打开时 Ctrl+Z 撤销一整次操作，打字时撤销文字输入。
1.0.3 工具栏打开时 Ctrl+Y 或 Ctrl+Shift+Z 重做。相同 PDF 各页共享最近 60 步，新增操作清空重做。输入时使用原生文本撤销与重做。重新加载插件后仅保留批注。
1.0.4 展开时默认不选工具。点击工具开启，再点同一按钮关闭。文字模式点击下一处自动保存并继续输入，可跨页。
1.0.5 套索取代移动。圈住本页 Ink Extras 对象的中心，拖选框移动，Delete 删除，Esc 取消选择。单个对象可直接拖动，切到 T 改字。原版手写笔迹请使用 Handwriting 套索。

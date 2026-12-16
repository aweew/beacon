# 关键成果视听反馈

战术模式与旧版城市模式共享 `src/ui/highlights.ts` 和 `highlights.css`。

- 访贤、劝降真正成功后揭晓武将肖像、姓名、五维与本命特技；单项基础属性达到90时使用“名将来投”题签。
- 据点真正易主后展示破城战旗、当前麾下据点数和城中驻军；战术模式在完成占领命令后触发，破墙不视作占领。
- 新入手宝物显示名称、典故与实际效果。旧版夺城演出接在详细战报之后，完成后再继续终局判断。
- 同次命令产生多个成果时逐项揭晓；Enter继续，Esc结束整组演出。演出不发奖、不消费随机数；俘虏不算新招募，读档与重绘不触发旧成果。
- 原创WebAudio五声音阶短乐句配合战鼓与锣声，三类成果旋律不同。沿用已有静音存储；关闭/跳过即时停止音符。无AudioContext时正常显示画面。
- 支持窄屏滚动、键盘焦点隔离及 `prefers-reduced-motion`。本轮未加入循环背景音乐或外部音乐素材。

验证命令：`pnpm exec tsc --noEmit`、`node --import tsx tools/highlights-check.ts`、`node --import tsx tools/tactical-ui-check.ts`、`node --import tsx tools/ui-smoke.ts`。音频专项采用模拟接口，只证明音符排程和静音清理；实际听感与手机真机需要独立验证。

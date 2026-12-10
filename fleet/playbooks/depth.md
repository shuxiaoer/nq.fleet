---
name: depth
description: "Depth procedure: the four-question rewrite that turns a task into expert-grade work. Read on demand when the Depth trigger fires."
---

# Depth — 四问改写程序

> 来源：Felix Rieseberg 的 Depth 野心，操作化为四问。
> 触发：正要用默认/朴素工具执行，或任务值得用专家级方法。
> 低价值任务不必走全流程——用 AMBITION_FRAMEWORK 的 Depth stance 即可。

## 四问

对当前任务逐问回答，然后把交付物按答案改写：

1. **What would a top pro do that I'm not asking for?**
   这个领域的第一名会做什么，是任务描述里没要求的？
   → 把那件事加进交付物，或明确说明为什么不做。

2. **Rawest material.**
   我拿到的是加工过的材料，还是最原始的材料？
   → 回到原始数据/原始日志/原始复现，不从二手摘要推断。

3. **Specific methods + tools.**
   我会用什么具体方法和工具？还是"我会认真做"这种空话？
   → 点名工具（数据库、统计模型、profiler、property test、blast-radius），
   不是"感觉"。

4. **What besides me would prove it right?**
   除了我，还有什么能证明它是对的？
   → 外部判官（Fleet 里 `fleet-panguan`）、可复现的证据、SHA 绑定回执。
   永远不要让模型给自己打分。

## 改写

回答完四问，重写交付物：把"我会做 X"改写成"我用工具 T 在原始材料 M 上，
产出可复现的证据 E，交外部判官 J 验证"。

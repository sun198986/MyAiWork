"""热点内容工坊 - 配置"""

import os
from dotenv import load_dotenv

load_dotenv()

# Claude API
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
DEFAULT_MODEL = "claude-sonnet-5-5"  # 性价比之选
PREMIUM_MODEL = "claude-opus-5-5"   # 重磅文章

# 热点源
HOT_SOURCES = {
    "toutiao": "https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc",
    "weibo": "https://weibo.com/ajax/side/hotSearch",
    "zhihu": "https://www.zhihu.com/api/v3/feed/topstory/hot-lists/total?limit=20",
}

# 输出目录
OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "outputs")

# 文章风格模板
STYLE_TEMPLATES = {
    "深度调查": "以记者调查视角，层层深入，引用数据，揭露问题本质",
    "热点快评": "短小精悍，观点鲜明，快速抓住事件核心矛盾",
    "民生叙事": "从普通人视角出发，讲好故事，引发共鸣",
    "数据解读": "以数据为支撑，图表辅助，理性分析趋势",
    "轻松科普": "通俗易懂，幽默风趣，用大白话讲专业知识",
}
"""AI 文章生成器 - 基于 Claude API"""

import os
import json
import anthropic
from datetime import datetime
from config import DEFAULT_MODEL, PREMIUM_MODEL, STYLE_TEMPLATES, OUTPUT_DIR


# 文章生成的 System Prompt
SYSTEM_PROMPT = """你是一位资深内容创作者，擅长为今日头条、微信公众号等平台撰写高质量文章。

## 你的能力
- 根据热点话题快速生成深度文章
- 适配不同风格：深度调查、热点快评、民生叙事、数据解读、轻松科普
- 文章结构清晰，有吸引人的标题、小标题、金句
- 善用数据和案例增强说服力
- 语言接地气，符合中文互联网阅读习惯

## 输出格式
1. 先给标题（15字以内，有冲击力）
2. 正文用 Markdown 格式
3. 适当使用小标题分段
4. 结尾有总结性金句
5. 文末标注参考来源

## 禁忌
- 不编造虚假数据
- 不煽动对立情绪
- 遵守中国法律法规"""


def generate_article(
    topic: str,
    style: str = "深度调查",
    hot_value: int = 0,
    source: str = "",
    model: str = DEFAULT_MODEL,
    api_key: str = "",
) -> dict:
    """
    根据话题和风格生成文章

    Args:
        topic: 热点话题标题
        style: 文章风格（深度调查/热点快评/民生叙事/数据解读/轻松科普）
        hot_value: 热度值
        source: 来源平台
        model: 使用的模型
        api_key: API密钥

    Returns:
        {title, content, style, topic, created_at}
    """
    key = api_key or os.getenv("ANTHROPIC_API_KEY", "")
    if not key:
        return {"error": "请设置 ANTHROPIC_API_KEY 环境变量"}

    client = anthropic.Anthropic(api_key=key)

    style_desc = STYLE_TEMPLATES.get(style, STYLE_TEMPLATES["深度调查"])

    prompt = f"""请就以下热点话题撰写一篇文章：

【话题】{topic}
【热度】{hot_value}
【来源】{source}
【风格要求】{style_desc}

请生成一篇完整的文章，用 Markdown 格式输出。标题要有冲击力。"""

    try:
        response = client.messages.create(
            model=model,
            max_tokens=64000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
        )

        # 提取文本内容
        content = ""
        for block in response.content:
            if block.type == "text":
                content += block.text

        # 提取标题（第一个 # 开头的行）
        title = topic
        for line in content.split("\n"):
            line = line.strip()
            if line.startswith("# ") and len(line) < 50:
                title = line.lstrip("# ").strip()
                break

        return {
            "title": title,
            "content": content,
            "style": style,
            "topic": topic,
            "source": source,
            "hot_value": hot_value,
            "model": model,
            "usage": {
                "input_tokens": response.usage.input_tokens,
                "output_tokens": response.usage.output_tokens,
            },
            "created_at": datetime.now().isoformat(),
        }

    except Exception as e:
        return {"error": str(e), "topic": topic}


def save_article(article: dict) -> str:
    """保存文章到本地"""
    if "error" in article:
        return ""

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # 文件名：日期_标题前20字
    date_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_title = article["title"][:20].replace("/", "_").replace(" ", "_")
    filename = f"{date_str}_{safe_title}.md"
    filepath = os.path.join(OUTPUT_DIR, filename)

    with open(filepath, "w", encoding="utf-8") as f:
        f.write(f"# {article['title']}\n\n")
        f.write(f"> 话题来源：{article['source']} | 热度：{article['hot_value']}\n")
        f.write(f"> 写作风格：{article['style']} | 模型：{article['model']}\n")
        f.write(f"> 生成时间：{article['created_at']}\n\n")
        f.write("---\n\n")
        f.write(article["content"])

    # 同时保存 JSON 元数据
    json_path = filepath.replace(".md", ".json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(article, f, ensure_ascii=False, indent=2)

    return filepath
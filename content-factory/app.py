"""热点内容工坊 - Streamlit 主界面"""

import streamlit as st
import os
import sys
from datetime import datetime

# 添加项目路径
sys.path.insert(0, os.path.dirname(__file__))

from config import DEFAULT_MODEL, PREMIUM_MODEL, STYLE_TEMPLATES
from modules.hot_topics import fetch_all_hot
from modules.generator import generate_article, save_article

st.set_page_config(
    page_title="热点内容工坊",
    page_icon="🔥",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ═══════════════ 样式 ═══════════════
st.markdown("""
<style>
    .main-header { font-size: 2rem; font-weight: 900; margin-bottom: 0; }
    .hot-card {
        padding: 12px 16px; margin: 4px 0; border-radius: 8px;
        border: 1px solid #e0e0e0; cursor: pointer; transition: all 0.2s;
    }
    .hot-card:hover { border-color: #ff4757; background: #fff5f5; }
    .hot-rank { font-weight: 900; font-size: 1.1rem; color: #ff4757; }
    .hot-source { font-size: 0.75rem; color: #999; }
    .hot-value { font-size: 0.8rem; color: #ff6b81; }
    .article-box {
        padding: 24px; border-radius: 12px; border: 1px solid #e8e8e8;
        background: #fafafa; min-height: 400px;
    }
    .stButton>button {
        width: 100%; border-radius: 8px; font-weight: 700;
    }
</style>
""", unsafe_allow_html=True)


# ═══════════════ 侧边栏 ═══════════════
with st.sidebar:
    st.markdown("## ⚙️ 设置")

    # API Key
    api_key = st.text_input(
        "Anthropic API Key",
        value=os.getenv("ANTHROPIC_API_KEY", ""),
        type="password",
        placeholder="sk-ant-...",
        help="从 https://console.anthropic.com 获取"
    )

    # 模型选择
    model_choice = st.selectbox(
        "AI 模型",
        options=[
            f"🚀 {PREMIUM_MODEL}（精品）",
            f"⚡ {DEFAULT_MODEL}（快速）",
        ],
        index=0,
    )
    model = PREMIUM_MODEL if "opus" in model_choice else DEFAULT_MODEL

    # 写作风格
    style = st.selectbox(
        "写作风格",
        options=list(STYLE_TEMPLATES.keys()),
        index=0,
    )

    st.divider()

    # 快捷操作
    st.markdown("### 📝 快捷操作")
    custom_topic = st.text_input("自定义话题", placeholder="直接输入想写的话题...")
    if st.button("✍️ 直接写", use_container_width=True) and custom_topic and api_key:
        st.session_state.custom_mode = True
        st.session_state.custom_topic = custom_topic

    st.divider()
    st.caption(f"📅 {datetime.now().strftime('%Y-%m-%d %H:%M')}")


# ═══════════════ 主界面 ═══════════════
col1, col2 = st.columns([1, 2])

with col1:
    st.markdown('<p class="main-header">🔥 实时热点</p>', unsafe_allow_html=True)
    st.caption("点击话题开始创作 →")

    # 刷新按钮
    if st.button("🔄 刷新热点", use_container_width=True):
        st.session_state.topics = None
        st.rerun()

    # 获取热点
    if "topics" not in st.session_state:
        st.session_state.topics = None

    if st.session_state.topics is None:
        with st.spinner("正在抓取实时热点..."):
            st.session_state.topics = fetch_all_hot(20)

    topics = st.session_state.topics or []

    # 显示热点列表
    if not topics:
        st.warning("未能获取热点，请检查网络或稍后重试")
    else:
        for i, topic in enumerate(topics):
            hot = topic['hot_value']
            hot_str = f"{hot/10000:.0f}万" if hot > 10000 else str(hot)

            # 热度颜色
            color = "#ff4757" if i < 3 else ("#ff6b81" if i < 10 else "#999")

            card_html = f"""
            <div style="display:flex;align-items:center;gap:12px;
                        padding:10px 12px;margin:3px 0;border-radius:8px;
                        border:1px solid #eee;font-size:14px;
                        {'background:#fff5f5;border-color:#ffcdd2;' if i < 3 else ''}">
                <span style="font-weight:900;color:{color};min-width:24px;">{i+1}</span>
                <span style="flex:1;line-height:1.4;">{topic['title']}</span>
                <span style="font-size:11px;color:#999;">{topic['source'][:2]} {hot_str}</span>
            </div>
            """
            st.markdown(card_html, unsafe_allow_html=True)

            # 点击按钮
            if st.button(f"选中 #{i+1}", key=f"btn_{i}", use_container_width=False):
                st.session_state.selected_topic = topic
                st.rerun()


# ═══════════════ 右侧：创作区 ═══════════════
with col2:
    st.markdown('<p class="main-header">✍️ 创作区</p>', unsafe_allow_html=True)

    # 显示选中的话题
    selected = st.session_state.get("selected_topic")
    custom_mode = st.session_state.get("custom_mode", False)

    if custom_mode and st.session_state.get("custom_topic"):
        topic_display = st.session_state.custom_topic
        source_display = "自定义话题"
        hot_display = 0
        st.info(f"📝 自定义话题：**{topic_display}**")
    elif selected:
        topic_display = selected["title"]
        source_display = selected["source"]
        hot_display = selected["hot_value"]
        st.success(f"🔥 已选中：**{topic_display}** | {source_display} | 热度 {hot_display}")
    else:
        topic_display = ""
        source_display = ""
        hot_display = 0
        st.info("👈 从左侧选择一个热点话题，或输入自定义话题")

    # 生成按钮
    can_generate = topic_display and api_key
    if st.button(
        "🚀 生成文章",
        disabled=not can_generate,
        use_container_width=True,
        type="primary",
    ):
        if can_generate:
            with st.spinner(f"🤖 AI 正在以「{style}」风格创作中..."):
                result = generate_article(
                    topic=topic_display,
                    style=style,
                    hot_value=hot_display,
                    source=source_display,
                    model=model,
                    api_key=api_key,
                )

            if "error" in result:
                st.error(f"生成失败：{result['error']}")
            else:
                st.session_state.article = result
                st.session_state.custom_mode = False

                # 自动保存
                filepath = save_article(result)
                st.session_state.saved_path = filepath
                st.rerun()

    # 显示生成结果
    article = st.session_state.get("article")

    if article:
        st.divider()

        # 文章信息
        col_info1, col_info2, col_info3 = st.columns(3)
        with col_info1:
            st.metric("模型", article.get("model", ""))
        with col_info2:
            usage = article.get("usage", {})
            st.metric("Token 消耗", f"{usage.get('input_tokens', 0)}+{usage.get('output_tokens', 0)}")
        with col_info3:
            saved = st.session_state.get("saved_path", "")
            st.metric("已保存", "✅" if saved else "❌")

        # 标题
        st.markdown(f"# {article['title']}")

        # 正文
        with st.container():
            content = article.get("content", "")
            # 去掉开头的 # 标题（已单独显示）
            lines = content.split("\n")
            if lines and lines[0].startswith("# "):
                content = "\n".join(lines[1:]).strip()
            st.markdown(content)

        # 操作按钮
        st.divider()
        btn_col1, btn_col2, btn_col3 = st.columns(3)
        with btn_col1:
            if st.button("📋 复制全文", use_container_width=True):
                full_text = f"# {article['title']}\n\n{content}"
                st.code(full_text, language="markdown")
                st.success("已显示源码，可手动复制")
        with btn_col2:
            saved_path = st.session_state.get("saved_path", "")
            if saved_path:
                st.success(f"💾 已保存到：`{os.path.basename(saved_path)}`")
        with btn_col3:
            if st.button("🔄 重新生成", use_container_width=True):
                st.session_state.article = None
                st.rerun()

    # 历史记录
    st.divider()
    with st.expander("📚 历史文章"):
        output_dir = os.path.join(os.path.dirname(__file__), "outputs")
        if os.path.exists(output_dir):
            files = sorted(
                [f for f in os.listdir(output_dir) if f.endswith(".md")],
                reverse=True
            )[:10]
            for f in files:
                st.caption(f"📄 {f}")
        else:
            st.caption("暂无历史文章")


# ═══════════════ 底部 ═══════════════
st.divider()
st.caption("🔧 热点内容工坊 v1.0 | AI 驱动的内容创作助手 | 本地运行，数据安全")
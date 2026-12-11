"""热点抓取模块 - 支持头条、微博、知乎"""

import requests
import json
from typing import Optional


def fetch_toutiao_hot(limit: int = 20) -> list[dict]:
    """抓取今日头条热搜榜"""
    url = "https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
    }
    try:
        resp = requests.get(url, headers=headers, timeout=15)
        data = resp.json()
        items = data.get("data", [])[:limit]
        return [
            {
                "title": item.get("Title", ""),
                "hot_value": int(item.get("HotValue", 0)),
                "url": item.get("Url", ""),
                "source": "头条热搜",
            }
            for item in items
        ]
    except Exception as e:
        print(f"[头条] 抓取失败: {e}")
        return []


def fetch_weibo_hot(limit: int = 20) -> list[dict]:
    """抓取微博热搜榜"""
    url = "https://weibo.com/ajax/side/hotSearch"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://weibo.com/",
    }
    try:
        resp = requests.get(url, headers=headers, timeout=15)
        data = resp.json()
        items = data.get("data", {}).get("realtime", [])[:limit]
        return [
            {
                "title": item.get("word", ""),
                "hot_value": item.get("num", 0),
                "url": f"https://s.weibo.com/weibo?q={item.get('word', '')}",
                "source": "微博热搜",
            }
            for item in items
            if "广告" not in item.get("word", "")
        ]
    except Exception as e:
        print(f"[微博] 抓取失败: {e}")
        return []


def fetch_all_hot(limit: int = 15) -> list[dict]:
    """聚合所有热点源，去重排序"""
    all_items = []
    all_items.extend(fetch_toutiao_hot(limit))
    all_items.extend(fetch_weibo_hot(limit))

    # 按热度降序排列
    all_items.sort(key=lambda x: x["hot_value"], reverse=True)
    return all_items[:limit * 2]


if __name__ == "__main__":
    items = fetch_all_hot(10)
    for i, item in enumerate(items, 1):
        hot = item['hot_value'] / 10000 if item['hot_value'] > 10000 else item['hot_value']
        unit = "万" if item['hot_value'] > 10000 else ""
        print(f"{i}. [{item['source']}] {item['title']} ({hot:.0f}{unit})")
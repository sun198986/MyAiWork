/** 头条「用心记录，从你的城市开始」本地投稿活动（信息以活动页为准） */
export interface LocalActivityTask {
  id: string
  title: string
  topic: string
  requirement: string
  reward: string
}

export const LOCAL_ACTIVITY = {
  id: '1882097351335948',
  name: '用心记录，从你的城市开始',
  /** 活动详情页 */
  url: 'https://mp.toutiao.com/profile_v3_public/public/activity/?activity_location=panel_invite_discuss_mp&id=1882097351335948',
  period: '2026-11-23 至 2027-01-31',
  reward: '36 万元',
  note: '每类任务累计 5 篇合格作品可参与瓜分；一篇作品只能选择一个任务话题，发布时须关联活动。',
  tasks: [
    {
      id: 'change',
      title: '记录当地变化',
      topic: '#记录当地变化#',
      requirement: '写清时间、地点、前后差别和实际影响',
      reward: '4.5 万元',
    },
    {
      id: 'experience',
      title: '分享本地生活经验',
      topic: '#分享本地生活经验#',
      requirement: '交代适用条件、过程和有效期',
      reward: '4.5 万元',
    },
    {
      id: 'people',
      title: '讲述本地名人名事',
      topic: '#讲述本地名人名事#',
      requirement: '讲清人物做了什么、事情怎样发展',
      reward: '4 万元',
    },
    {
      id: 'folk',
      title: '记录民俗与本地热闹事',
      topic: '#记录民俗与本地热闹事#',
      requirement: '体现地方特色，区分事实、转述与感受',
      reward: '3.5 万元',
    },
  ] as LocalActivityTask[],
}

export type LocalActivityTaskId = typeof LOCAL_ACTIVITY.tasks[number]['id']

export function getLocalActivityTask(id: string): LocalActivityTask | undefined {
  return LOCAL_ACTIVITY.tasks.find(task => task.id === id)
}

/** 传给生成器的活动上下文 */
export interface LocalActivityContext {
  id: string
  name: string
  taskId: string
  taskTitle: string
  topic: string
  requirement: string
}
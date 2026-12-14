import { Alert, Button, Divider, Modal, Space, Spin, Tag, Typography } from 'antd'
import { CheckCircleOutlined, LoginOutlined, LogoutOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import type { PublishStatus } from '../services/publisher'

const { Text, Paragraph } = Typography

interface Props {
  open: boolean
  status: PublishStatus | null
  loading: boolean
  onClose: () => void
  onRefresh: () => void
  onLogin: () => void
  onLogout: () => void
}

export function ToutiaoAccountModal({ open, status, loading, onClose, onRefresh, onLogin, onLogout }: Props) {
  const waiting = status?.login.status === 'waiting'
  const connected = Boolean(status?.hasSession)

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title="头条号账号"
      width={460}
    >
      {connected ? (
        <>
          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            message="已登录头条号"
            description="登录态只保存在本机，不会上传。发布时程序会打开发布页并填入内容，你在应用内确认后由程序代点发布。"
          />
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Tag color="green">已连接</Tag>
            {status?.lastPublish?.at && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                上次操作：{new Date(status.lastPublish.at).toLocaleString('zh-CN')}
              </Text>
            )}
          </div>
          {status?.lastPublish?.message && (
            <Paragraph type="secondary" style={{ fontSize: 12, marginTop: 10 }}>
              {status.lastPublish.message}
            </Paragraph>
          )}
          <Space style={{ marginTop: 16 }}>
            <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
              刷新状态
            </Button>
            <Button icon={<LoginOutlined />} onClick={onLogin} loading={loading}>
              重新登录
            </Button>
            <Button danger icon={<LogoutOutlined />} onClick={onLogout} loading={loading}>
              退出登录
            </Button>
          </Space>
        </>
      ) : waiting ? (
        <>
          <Alert
            type="info"
            showIcon
            message="请在弹出的窗口中扫码登录"
            description="已打开今日头条登录窗口，请查看任务栏。用今日头条 App 扫码，登录成功后这里会自动更新。"
          />
          <div style={{ textAlign: 'center', padding: '26px 0 10px' }}>
            <Spin />
          </div>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
              我已完成登录，刷新状态
            </Button>
          </Space>
          <div style={{ fontSize: 12, color: '#999', marginTop: 10 }}>
            二维码过期的话，直接关掉登录窗口，再重新点「打开登录窗口」。
          </div>
        </>
      ) : (
        <>
          <Alert
            type="warning"
            showIcon
            message="还没有登录头条号"
            description="点击下方按钮会打开今日头条扫码登录窗口。登录一次后，程序会记住本机登录态。"
          />
          {status?.login.status === 'error' && (
            <Alert
              type="error"
              showIcon
              style={{ marginTop: 12 }}
              message="登录失败"
              description={status.login.message}
            />
          )}
          <div style={{ marginTop: 16 }}>
            <Button type="primary" icon={<LoginOutlined />} onClick={onLogin} loading={loading}>
              打开登录窗口
            </Button>
          </div>
        </>
      )}

      <Divider style={{ margin: '18px 0 12px' }} />

      <div style={{ fontSize: 12, color: '#999', lineHeight: 1.8 }}>
        <div><SafetyCertificateOutlined /> 登录态文件仅保存在本机用户目录，不上传服务器。</div>
        <div>发布为半自动：程序负责打开页面和填入内容，你在应用内点「确认发布」后才代点平台发布按钮。</div>
        <div>平台可能要求验证码或二次验证，按页面提示操作即可。</div>
      </div>
    </Modal>
  )
}
import mark from '../mark.svg'
import { useEffect, useRef, useState } from 'react'
import {
  Info,
  LogIn,
  LogOut,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { Dialog } from './Auth'

function groupName(value) {
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  const day = new Date(value).toDateString()
  if (day === today.toDateString()) return 'Today'
  return day === yesterday.toDateString() ? 'Yesterday' : 'Earlier'
}

export default function Sidebar({
  account,
  preview,
  chats,
  current,
  query,
  setQuery,
  drawer,
  openChat,
  newChat,
  editChat,
  signOut,
  openAuth,
  disabled,
  onClose,
  onCollapse,
}) {
  const [menu, setMenu] = useState(null)
  const [action, setAction] = useState(null)
  const [title, setTitle] = useState('')
  const search = useRef(null)
  useEffect(() => {
    function close(e) {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !e.target.closest('.chat-row')))
        setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])

  function manage(chat, type) {
    setMenu(null)
    setTitle(chat.title)
    setAction({ chat, type })
  }

  return (
    <aside className={'sidebar' + (drawer ? ' is-open' : '')}>
      <div className="sidebar-top">
        <a className="brand" href="/" aria-label="Mindspace home">
          <img src={mark} width="33" height="33" alt="" />
          Mindspace
        </a>
        <button
          className="icon-button desktop-only"
          aria-label="Collapse sidebar"
          onClick={onCollapse}
        >
          <PanelLeftClose size={18} />
        </button>
        <button className="icon-button mobile-close" aria-label="Close sidebar" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <button className="new-chat" disabled={disabled} onClick={newChat}>
        <Plus size={18} />
        New conversation
      </button>
      {account && (
        <label className="search">
          <Search size={16} />
          <input
            ref={search}
            type="search"
            maxLength={100}
            placeholder="Search conversations"
            aria-label="Search conversations"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <div className="history">
        <h2 className="history-heading">{query ? 'Search results' : 'Recent chats'}</h2>
        {!chats.length && (
          <div className="history-empty">
            <MessageCircle size={20} />
            <span>
              {query
                ? 'No matching chats.'
                : account
                  ? 'Your conversations will appear here.'
                  : preview
                    ? 'Chat history is unavailable in preview mode.'
                    : 'Sign in to see your conversations here.'}
            </span>
          </div>
        )}
        {['Today', 'Yesterday', 'Earlier'].map((group) => {
          const items = chats.filter((c) => groupName(c.updated_at) === group)
          return (
            items.length > 0 && (
              <section key={group}>
                <h3 className="group-label">{group}</h3>
                {items.map((chat) => (
                  <div
                    className={'chat-row' + (current?.id === chat.id ? ' active' : '')}
                    key={chat.id}
                  >
                    <button
                      className="chat-link"
                      disabled={disabled}
                      onClick={() => {
                        setMenu(null)
                        openChat(chat.id)
                      }}
                    >
                      <MessageSquare size={15} />
                      <span>{chat.title}</span>
                    </button>
                    <button
                      className="chat-menu-button"
                      disabled={disabled}
                      aria-label={'Options for ' + chat.title}
                      aria-expanded={menu === chat.id}
                      onClick={() => setMenu(menu === chat.id ? null : chat.id)}
                    >
                      <MoreHorizontal size={17} />
                    </button>
                    {menu === chat.id && (
                      <div className="chat-menu">
                        <button onClick={() => manage(chat, 'rename')}>
                          <Pencil size={14} />
                          Rename
                        </button>
                        <button className="danger" onClick={() => manage(chat, 'delete')}>
                          <Trash2 size={14} />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            )
          )
        })}
      </div>
      <div className="profile">
        {account ? (
          <>
            <div className="avatar">
              {account.picture ? (
                <img src={account.picture} alt="" referrerPolicy="no-referrer" />
              ) : (
                account.name[0]
              )}
            </div>
            <div className="profile-text">
              <strong>{account.name}</strong>
              <span>{account.email}</span>
            </div>
            <button className="icon-button" aria-label="Sign out" onClick={() => signOut()}>
              <LogOut size={17} />
            </button>
          </>
        ) : (
          <button className="guest-profile" onClick={openAuth}>
            {preview ? <Info size={17} /> : <LogIn size={17} />}
            {preview ? 'About this preview' : 'Sign in with Google'}
          </button>
        )}
      </div>
      {action && (
        <Dialog
          title={action.type === 'rename' ? 'Rename conversation' : 'Delete conversation?'}
          onClose={() => setAction(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              editChat(action.chat, action.type === 'rename' ? { title: title.trim() } : null)
              setAction(null)
            }}
          >
            {action.type === 'rename' ? (
              <input
                className="title-input"
                aria-label="Conversation title"
                autoFocus
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            ) : (
              <p>“{action.chat.title}” and its messages will be permanently deleted.</p>
            )}
            <div className="flex justify-end items-center gap-4">
              <button type="button" onClick={() => setAction(null)}>
                Cancel
              </button>
              <button
                className={'primary ' + action.type}
                disabled={action.type === 'rename' && !title.trim()}
              >
                {action.type === 'rename' ? 'Save' : 'Delete'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </aside>
  )
}

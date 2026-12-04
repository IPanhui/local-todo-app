import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Folder,
  FolderPlus,
  Home,
  Infinity as InfinityIcon,
  List as ListIcon,
  Plus,
  Star,
  Sun,
  Tag,
  Trash2,
} from 'lucide-react';
import { AppSettings, ListGroup, SmartListId, TodoList, TodoTask } from '../types/todo';
import { getTodayStr } from '../utils/helpers';
import { collectTags } from '../utils/tags';

export type ActiveView =
  | { type: 'smart'; id: SmartListId }
  | { type: 'list'; id: string }
  | { type: 'agent' }
  | { type: 'trash' }
  | { type: 'search' };

interface SidebarProps {
  isOpen: boolean;
  darkMode: boolean;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  lists: TodoList[];
  groups: ListGroup[];
  tasks: TodoTask[];
  trashCount?: number;
  pendingAgentCount?: number;
  settings: AppSettings;
  onCreateList: (name: string, groupId?: string | null) => void;
  onCreateGroup: (name: string) => void;
  onToggleGroup: (groupId: string) => void;
  onRenameGroup: (groupId: string, name: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onGroupContextMenu?: (e: React.MouseEvent, group: ListGroup) => void;
  onRenameList?: (listId: string, name: string) => void;
  onListContextMenu: (e: React.MouseEvent, list: TodoList) => void;
  onDropTaskOnList: (taskId: string, listId: string) => void;
  onDropTaskOnSmartList: (taskId: string, smartId: SmartListId) => void;
  onReorderLists: (draggedListId: string, targetListId: string) => void;
  onMoveListToGroup: (listId: string, groupId: string | null) => void;
  onTagClick?: (tag: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  darkMode,
  activeView,
  onSelectView,
  lists,
  groups,
  tasks,
  trashCount = 0,
  pendingAgentCount = 0,
  settings,
  onCreateList,
  onCreateGroup,
  onToggleGroup,
  onRenameGroup,
  onDeleteGroup,
  onGroupContextMenu,
  onRenameList,
  onListContextMenu,
  onDropTaskOnList,
  onDropTaskOnSmartList,
  onTagClick,
  onReorderLists,
  onMoveListToGroup,
}) => {
  const [newListName, setNewListName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListName, setEditingListName] = useState('');
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const newGroupInputRef = useRef<HTMLInputElement | null>(null);
  const tags = useMemo(() => collectTags(tasks), [tasks]);

  useEffect(() => {
    if (creatingGroup) {
      window.setTimeout(() => newGroupInputRef.current?.focus(), 40);
    }
  }, [creatingGroup]);

  const today = getTodayStr();
  const incompleteTasks = tasks.filter((t) => t.status !== 'completed');

  const counts = {
    myDay: incompleteTasks.filter((t) => t.myDayDate === today).length,
    important: incompleteTasks.filter((t) => t.importance === 'high').length,
    planned: incompleteTasks.filter((t) => Boolean(t.dueDate)).length,
    calendar: incompleteTasks.length,
    all: incompleteTasks.length,
    completed: tasks.filter((t) => t.status === 'completed').length,
  };

  const defaultList = lists.find((l) => l.isDefault) || lists[0];
  const customLists = lists.filter((l) => l.id !== defaultList?.id);
  const ungroupedLists = customLists.filter((l) => !l.groupId);

  const countForList = (listId: string) =>
    incompleteTasks.filter((t) => t.listId === listId).length;

  const handleCreateListSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    onCreateList(newListName.trim(), null);
    setNewListName('');
  };

  const handleCreateGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      setCreatingGroup(false);
      return;
    }
    onCreateGroup(newGroupName.trim());
    setNewGroupName('');
    setCreatingGroup(false);
  };

  const navItemBase = (isActive: boolean, isDragOver = false) =>
    `group flex items-center justify-between px-3.5 py-2 mx-1.5 rounded-[5px] text-[13.5px] cursor-pointer transition-all duration-150 ease-out active:scale-[0.99] relative ${
      isDragOver
        ? darkMode
          ? 'bg-[#2564cf]/30 ring-1 ring-[#78a5f2]'
          : 'bg-[#eff6fc] ring-1 ring-[#2564cf]'
        : isActive
        ? darkMode
          ? 'bg-[#323130] font-semibold text-white'
          : 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] font-semibold text-[#2564cf]'
        : darkMode
        ? 'text-[#e1dfdd] hover:bg-[#292827]'
        : 'text-[#323130] hover:bg-[#e7e5e3]/70'
    }`;

  const smartItems: Array<{
    id: SmartListId;
    label: string;
    icon: React.ReactNode;
    count: number;
    visible: boolean;
  }> = [
    {
      id: 'myDay',
      label: '我的一天',
      icon: <Sun className="w-[18px] h-[18px] text-[#5c7cfa]" />,
      count: counts.myDay,
      visible: true,
    },
    {
      id: 'important',
      label: '重要',
      icon: <Star className="w-[18px] h-[18px] text-[#d6457b]" />,
      count: counts.important,
      visible: true,
    },
    {
      id: 'planned',
      label: '计划内',
      icon: <Calendar className="w-[18px] h-[18px] text-[#0f8b8d]" />,
      count: counts.planned,
      visible: true,
    },
    {
      id: 'calendar',
      label: '日历',
      icon: <CalendarDays className="w-[18px] h-[18px] text-[#2564cf]" />,
      count: counts.calendar,
      visible: true,
    },
    {
      id: 'all',
      label: '全部',
      icon: <InfinityIcon className="w-[18px] h-[18px] text-[#7b5ea7]" />,
      count: counts.all,
      visible: settings.showAllSmartList,
    },
    {
      id: 'completed',
      label: '已完成',
      icon: <CheckCircle2 className="w-[18px] h-[18px] text-[#107c41]" />,
      count: 0,
      visible: settings.showCompletedSmartList,
    },
  ];

  const renderListItem = (list: TodoList, indent = false) => {
    const isActive = activeView.type === 'list' && activeView.id === list.id;
    const count = countForList(list.id);
    const isDragOver = dragOverId === list.id;

    return (
      <div
        key={list.id}
        draggable={!list.isDefault}
        onDragStart={(e) => {
          if (!list.isDefault) {
            e.dataTransfer.setData('text/list-id', list.id);
          }
        }}
        onClick={() => editingListId !== list.id && onSelectView({ type: 'list', id: list.id })}
        onDoubleClick={() => {
          if (!list.isDefault && onRenameList) {
            setEditingListId(list.id);
            setEditingListName(list.displayName);
          }
        }}
        onContextMenu={(e) => onListContextMenu(e, list)}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverId(list.id);
        }}
        onDragLeave={() => setDragOverId(null)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverId(null);
          const listId = e.dataTransfer.getData('text/list-id');
          if (listId && !list.isDefault) {
            onReorderLists(listId, list.id);
            return;
          }
          const taskId = e.dataTransfer.getData('text/task-id');
          if (taskId) onDropTaskOnList(taskId, list.id);
        }}
        className={`${navItemBase(isActive, isDragOver)} ${indent ? 'pl-8' : ''}`}
      >
        {isActive && (
          <span
            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r animate-pill-in"
            style={{ backgroundColor: darkMode ? '#78a5f2' : '#2564cf' }}
          />
        )}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {list.isDefault ? (
            <Home className="w-[18px] h-[18px] text-[#2564cf] shrink-0" />
          ) : list.emoji ? (
            <span className="text-[16px] leading-none shrink-0">{list.emoji}</span>
          ) : (
            <ListIcon className="w-[18px] h-[18px] text-[#2564cf] shrink-0" />
          )}
          {editingListId === list.id ? (
            <input
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              value={editingListName}
              onChange={(e) => setEditingListName(e.target.value)}
              onBlur={() => {
                if (editingListName.trim()) {
                  onRenameList?.(list.id, editingListName.trim());
                }
                setEditingListId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (editingListName.trim()) {
                    onRenameList?.(list.id, editingListName.trim());
                  }
                  setEditingListId(null);
                } else if (e.key === 'Escape') {
                  setEditingListId(null);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full px-1.5 py-0.5 text-[13px] rounded border outline-none ${
                darkMode
                  ? 'bg-[#201f1e] border-[#78a5f2] text-white'
                  : 'bg-white border-[#2564cf] text-[#323130]'
              }`}
            />
          ) : (
            <span className="truncate">{list.displayName}</span>
          )}
        </div>
        {count > 0 && (
          <span
            className={`text-[12px] ml-2 shrink-0 ${
              darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
            }`}
          >
            {count}
          </span>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-hidden={!isOpen}
      className={`shrink-0 overflow-hidden transition-[width,opacity,border-color] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] z-20 ${
        isOpen
          ? 'w-[280px] opacity-100 border-r'
          : 'w-0 opacity-0 border-r-0 pointer-events-none'
      } ${
        darkMode
          ? 'bg-[#201f1e] border-[#323130] text-[#e1dfdd]'
          : 'bg-[#f3f2f1] border-[#e1dfdd] text-[#323130]'
      }`}
    >
      <div
        className={`w-[280px] h-full flex flex-col transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen ? 'translate-x-0' : '-translate-x-4'
        }`}
      >
      {/* Scrollable Navigation Area */}
      <div className="flex-1 overflow-y-auto py-2">
        {/* Smart Lists */}
        <div className="space-y-0.5">
          {smartItems
            .filter((item) => item.visible)
            .map((item) => {
              const isActive = activeView.type === 'smart' && activeView.id === item.id;
              const isDragOver = dragOverId === `smart:${item.id}`;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectView({ type: 'smart', id: item.id })}
                  onDragOver={(e) => {
                    if (
                      item.id === 'myDay' ||
                      item.id === 'important' ||
                      item.id === 'completed' ||
                      item.id === 'planned' ||
                      item.id === 'calendar'
                    ) {
                      e.preventDefault();
                      setDragOverId(`smart:${item.id}`);
                    }
                  }}
                  onDragLeave={() => setDragOverId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    const taskId = e.dataTransfer.getData('text/task-id');
                    if (taskId) onDropTaskOnSmartList(taskId, item.id);
                  }}
                  className={navItemBase(isActive, isDragOver)}
                >
                  {isActive && (
                    <span
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r animate-pill-in"
                      style={{ backgroundColor: darkMode ? '#78a5f2' : '#2564cf' }}
                    />
                  )}
                  <div className="flex items-center gap-3 min-w-0">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.count > 0 && (
                    <span
                      className={`text-[12px] ml-2 shrink-0 ${
                        darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </div>
              );
            })}

          {/* AI Assistant Page */}
          {(settings.aiEnabled ?? true) && (
            <div
              onClick={() => onSelectView({ type: 'agent' })}
              className={navItemBase(activeView.type === 'agent', false)}
            >
              {activeView.type === 'agent' && (
                <span
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r animate-pill-in"
                  style={{ backgroundColor: darkMode ? '#78a5f2' : '#2564cf' }}
                />
              )}
              <div className="flex items-center gap-3 min-w-0">
                <Bot className="w-[18px] h-[18px] text-[#2564cf] dark:text-[#78a5f2] shrink-0" />
                <span className="truncate">AI 助手</span>
              </div>
              {pendingAgentCount > 0 && (
                <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[#d13438] text-white font-semibold ml-2 shrink-0">
                  {pendingAgentCount}
                </span>
              )}
            </div>
          )}

          {/* Recycle Bin */}
          <div
            onClick={() => onSelectView({ type: 'trash' })}
            className={navItemBase(activeView.type === 'trash', false)}
          >
            {activeView.type === 'trash' && (
              <span
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r animate-pill-in"
                style={{ backgroundColor: darkMode ? '#f1707b' : '#c4314b' }}
              />
            )}
            <div className="flex items-center gap-3 min-w-0">
              <Trash2 className="w-[18px] h-[18px] text-[#8a8886] shrink-0" />
              <span className="truncate">回收站</span>
            </div>
            {trashCount > 0 && (
              <span
                className={`text-[12px] ml-2 shrink-0 ${
                  darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
                }`}
              >
                {trashCount}
              </span>
            )}
          </div>

          {/* Default "任务" List */}
          {defaultList && renderListItem(defaultList)}
        </div>

        {/* Divider (also accepts dropping custom lists out of a group) */}
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('text/list-id')) {
              e.preventDefault();
              setDragOverId('ungroup-zone');
            }
          }}
          onDragLeave={() => setDragOverId(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOverId(null);
            const listId = e.dataTransfer.getData('text/list-id');
            if (listId) onMoveListToGroup(listId, null);
          }}
          className={`my-2.5 mx-4 border-t transition-all ${
            dragOverId === 'ungroup-zone'
              ? 'border-[#2564cf] border-t-2'
              : darkMode
              ? 'border-[#3b3a39]'
              : 'border-[#edebe9]'
          }`}
        />

        {/* Groups */}
        <div className="space-y-0.5">
          {groups.map((group) => {
            const groupLists = customLists.filter((l) => l.groupId === group.id);
            const isEditing = editingGroupId === group.id;
            const isGroupDragOver = dragOverId === `group:${group.id}`;

            return (
              <div key={group.id}>
                <div
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('text/list-id')) {
                      e.preventDefault();
                      setDragOverId(`group:${group.id}`);
                    }
                  }}
                  onDragLeave={() => setDragOverId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    const listId = e.dataTransfer.getData('text/list-id');
                    if (listId) onMoveListToGroup(listId, group.id);
                  }}
                  className={`group flex items-center justify-between px-3.5 py-2 mx-1.5 rounded-[4px] text-[14px] cursor-pointer ${
                    isGroupDragOver
                      ? darkMode
                        ? 'bg-[#2564cf]/30 ring-1 ring-[#78a5f2]'
                        : 'bg-[#eff6fc] ring-1 ring-[#2564cf]'
                      : darkMode
                      ? 'hover:bg-[#292827]'
                      : 'hover:bg-[#f3f2f1]'
                  }`}
                  onClick={() => !isEditing && onToggleGroup(group.id)}
                  onDoubleClick={() => {
                    setEditingGroupId(group.id);
                    setEditingGroupName(group.displayName);
                  }}
                  onContextMenu={(e) => {
                    if (onGroupContextMenu) {
                      e.preventDefault();
                      e.stopPropagation();
                      onGroupContextMenu(e, group);
                    }
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Folder className="w-[17px] h-[17px] text-[#605e5c] dark:text-[#a19f9d] shrink-0" />
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editingGroupName}
                        onChange={(e) => setEditingGroupName(e.target.value)}
                        onBlur={() => {
                          if (editingGroupName.trim()) {
                            onRenameGroup(group.id, editingGroupName.trim());
                          }
                          setEditingGroupId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (editingGroupName.trim()) {
                              onRenameGroup(group.id, editingGroupName.trim());
                            }
                            setEditingGroupId(null);
                          } else if (e.key === 'Escape') {
                            setEditingGroupId(null);
                          }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className={`w-full px-1 py-0.5 text-[13px] rounded border outline-none ${
                          darkMode
                            ? 'bg-[#323130] border-[#605e5c] text-white'
                            : 'bg-white border-[#2564cf] text-[#323130]'
                        }`}
                      />
                    ) : (
                      <span className="truncate font-medium">{group.displayName}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!onGroupContextMenu && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteGroup(group.id);
                        }}
                        title="解散列表组（组内列表保留）"
                        className="opacity-0 group-hover:opacity-100 text-[11px] px-1.5 py-0.5 rounded hover:bg-black/10 text-[#a19f9d] hover:text-[#d13438]"
                      >
                        解散
                      </button>
                    )}
                    <ChevronRight
                      className={`w-4 h-4 text-[#8a8886] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        group.isExpanded ? 'rotate-90' : ''
                      }`}
                    />
                  </div>
                </div>

                <div
                  className="collapsible-grid"
                  data-open={group.isExpanded ? 'true' : 'false'}
                >
                  <div className="collapsible-inner space-y-0.5 pt-0.5">
                    {groupLists.map((l) => renderListItem(l, true))}
                    {groupLists.length === 0 && (
                      <div className="pl-10 py-1.5 text-[12px] text-[#8a8886]">
                        右键列表可移入此组
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Ungrouped Custom Lists */}
          {ungroupedLists.map((list) => renderListItem(list))}
        </div>

        {/* Tags (#hashtags found in task titles) */}
        {tags.length > 0 && onTagClick && (
          <div className="pt-2">
            <div
              className={`mx-3.5 mt-1 mb-1 flex items-center gap-1.5 text-[12px] font-semibold ${
                darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>标签</span>
            </div>
            <div className="space-y-0.5">
              {tags.map(({ tag, count }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onTagClick(tag)}
                  title={`筛选标签 ${tag}`}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-1.5 mx-1.5 rounded-[5px] text-[13.5px] text-left cursor-pointer transition-all duration-150 ease-out active:scale-[0.99] ${
                    darkMode
                      ? 'text-[#e1dfdd] hover:bg-[#292827]'
                      : 'text-[#323130] hover:bg-[#e7e5e3]/70'
                  }`}
                  style={{ maxWidth: 'calc(100% - 12px)' }}
                >
                  <span className="truncate">{tag}</span>
                  <span
                    className={`text-[12px] shrink-0 ${darkMode ? 'text-[#a19f9d]' : 'text-[#605e5c]'}`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom: New List & New Group */}
      <div
        className={`border-t p-2 shrink-0 ${
          darkMode ? 'border-[#323130] bg-[#201f1e]' : 'border-[#e1dfdd] bg-[#f3f2f1]'
        }`}
      >
        <div className="collapsible-grid" data-open={creatingGroup ? 'true' : 'false'}>
          <div className="collapsible-inner">
            <form onSubmit={handleCreateGroupSubmit} className="mb-1.5 px-1.5">
              <div className="flex items-center gap-2 px-2 py-1.5 rounded border border-[#2564cf]">
                <FolderPlus className="w-4 h-4 text-[#2564cf] shrink-0" />
                <input
                  ref={newGroupInputRef}
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onBlur={() => {
                    if (!newGroupName.trim()) setCreatingGroup(false);
                  }}
                  placeholder="输入新组名称，回车创建"
                  className="w-full text-[13px] bg-transparent outline-none"
                />
              </div>
            </form>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <form onSubmit={handleCreateListSubmit} className="flex-1 flex items-center">
            <div
              className={`flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[4px] transition-colors ${
                darkMode ? 'hover:bg-[#292827]' : 'hover:bg-[#f3f2f1]'
              }`}
            >
              <Plus className="w-[18px] h-[18px] text-[#2564cf] shrink-0" />
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="新建列表"
                className={`w-full text-[14px] bg-transparent outline-none placeholder:text-[#2564cf] ${
                  darkMode ? 'text-white' : 'text-[#323130]'
                }`}
              />
            </div>
          </form>

          <button
            type="button"
            onClick={() => setCreatingGroup((v) => !v)}
            title="创建列表组"
            className={`p-2 rounded-[4px] transition-colors cursor-pointer ${
              darkMode
                ? 'text-[#a19f9d] hover:bg-[#292827] hover:text-white'
                : 'text-[#605e5c] hover:bg-[#f3f2f1] hover:text-[#2564cf]'
            }`}
          >
            <FolderPlus className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
      </div>
    </aside>
  );
};

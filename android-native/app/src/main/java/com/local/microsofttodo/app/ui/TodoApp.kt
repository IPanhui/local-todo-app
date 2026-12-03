package com.local.microsofttodo.app.ui

import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Sort
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDrawerState
import androidx.compose.material3.DrawerValue
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.local.microsofttodo.app.TodoViewModel
import com.local.microsofttodo.app.data.SMART_ALL
import com.local.microsofttodo.app.data.SMART_COMPLETED
import com.local.microsofttodo.app.data.SMART_IMPORTANT
import com.local.microsofttodo.app.data.SMART_MY_DAY
import com.local.microsofttodo.app.data.SMART_PLANNED
import com.local.microsofttodo.app.data.TodoDatabase
import com.local.microsofttodo.app.data.TodoTask
import com.local.microsofttodo.app.util.Dates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class SmartEntry(val id: String, val label: String, val emoji: String)

private val SMART_LISTS = listOf(
    SmartEntry(SMART_MY_DAY, "我的一天", "☀️"),
    SmartEntry(SMART_IMPORTANT, "重要", "⭐"),
    SmartEntry(SMART_PLANNED, "计划内", "📅"),
    SmartEntry(SMART_ALL, "全部", "📋"),
    SmartEntry(SMART_COMPLETED, "已完成", "✅"),
)

private val SORT_OPTIONS = listOf(
    "manual" to "手动顺序",
    "dueDate" to "截止日期",
    "importance" to "重要性",
    "createdDateTime" to "创建日期",
    "title" to "字母顺序",
)

@Composable
fun TodoApp(vm: TodoViewModel) {
    val dbState by vm.db.collectAsStateWithLifecycle()
    val database = dbState
    val darkMode = database?.settings?.darkMode ?: isSystemInDarkTheme()
    TodoTheme(darkTheme = darkMode) {
        if (database == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        } else {
            AppContent(vm, database)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AppContent(vm: TodoViewModel, database: TodoDatabase) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }
    val drawerState = rememberDrawerState(DrawerValue.Closed)

    var activeSmart by rememberSaveable { mutableStateOf(SMART_MY_DAY) }
    var activeListId by rememberSaveable { mutableStateOf<String?>(null) }
    var searchActive by rememberSaveable { mutableStateOf(false) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var sortBy by rememberSaveable { mutableStateOf("manual") }
    var sortDesc by rememberSaveable { mutableStateOf(false) }
    var sortMenuOpen by remember { mutableStateOf(false) }
    var selectedTaskId by rememberSaveable { mutableStateOf<String?>(null) }
    var settingsOpen by remember { mutableStateOf(false) }
    var newListDialogOpen by remember { mutableStateOf(false) }
    var newListName by remember { mutableStateOf("") }
    var addTaskText by remember { mutableStateOf("") }

    val activeList = database.lists.firstOrNull { it.id == activeListId }
    val title = activeList?.displayName ?: SMART_LISTS.firstOrNull { it.id == activeSmart }?.label ?: "我的一天"

    val exportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val ok = withContext(Dispatchers.IO) {
                    runCatching {
                        context.contentResolver.openOutputStream(uri)?.use {
                            it.write(vm.exportText().toByteArray(Charsets.UTF_8))
                        } != null
                    }.getOrDefault(false)
                }
                snackbarHostState.showSnackbar(if (ok) "已导出备份" else "导出失败")
            }
        }
    }

    val importLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val text = withContext(Dispatchers.IO) {
                    runCatching {
                        context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                    }.getOrNull()
                }
                val ok = text != null && vm.importText(text)
                snackbarHostState.showSnackbar(if (ok) "导入成功" else "导入失败：文件不是有效的 todo-db.json")
            }
        }
    }

    val tasks = visibleTasks(database, activeSmart, activeListId, searchQuery)
    val incomplete = sortTasks(tasks.filter { !it.isCompleted }, sortBy, sortDesc)
    val completed = sortTasks(tasks.filter { it.isCompleted }, sortBy, sortDesc)

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            DrawerContent(
                database = database,
                activeSmart = activeSmart,
                activeListId = activeListId,
                onSelectSmart = {
                    activeSmart = it
                    activeListId = null
                    searchActive = false
                    searchQuery = ""
                    scope.launch { drawerState.close() }
                },
                onSelectList = {
                    activeListId = it
                    searchActive = false
                    searchQuery = ""
                    scope.launch { drawerState.close() }
                },
                onNewList = { newListDialogOpen = true },
                onOpenSettings = {
                    settingsOpen = true
                    scope.launch { drawerState.close() }
                },
            )
        },
    ) {
        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            topBar = {
                TopAppBar(
                    title = {
                        if (searchActive) {
                            TextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text("搜索任务", fontSize = 14.sp) },
                                singleLine = true,
                                colors = TextFieldDefaults.colors(
                                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                                    unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                                    focusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent,
                                    unfocusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        } else {
                            Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = {
                            if (searchActive) {
                                searchActive = false
                                searchQuery = ""
                            } else {
                                scope.launch { drawerState.open() }
                            }
                        }) {
                            Icon(
                                imageVector = if (searchActive) Icons.Filled.Close else Icons.Filled.Menu,
                                contentDescription = "菜单",
                            )
                        }
                    },
                    actions = {
                        IconButton(onClick = { searchActive = !searchActive }) {
                            Icon(Icons.Filled.Search, contentDescription = "搜索")
                        }
                        Box {
                            IconButton(onClick = { sortMenuOpen = true }) {
                                Icon(Icons.AutoMirrored.Filled.Sort, contentDescription = "排序")
                            }
                            DropdownMenu(expanded = sortMenuOpen, onDismissRequest = { sortMenuOpen = false }) {
                                SORT_OPTIONS.forEach { (key, label) ->
                                    DropdownMenuItem(
                                        text = { Text(if (sortBy == key) "✓ $label" else label) },
                                        onClick = {
                                            sortBy = key
                                            sortMenuOpen = false
                                        },
                                    )
                                }
                                HorizontalDivider()
                                DropdownMenuItem(
                                    text = { Text(if (sortDesc) "✓ 降序" else "降序") },
                                    onClick = {
                                        sortDesc = true
                                        sortMenuOpen = false
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text(if (!sortDesc) "✓ 升序" else "升序") },
                                    onClick = {
                                        sortDesc = false
                                        sortMenuOpen = false
                                    },
                                )
                            }
                        }
                        IconButton(onClick = { settingsOpen = true }) {
                            Icon(Icons.Filled.Settings, contentDescription = "设置")
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface,
                    ),
                )
            },
            bottomBar = {
                AddTaskBar(
                    value = addTaskText,
                    onValueChange = { addTaskText = it },
                    onSubmit = {
                        val targetList = activeList?.id
                            ?: database.lists.firstOrNull { it.isDefault == true }?.id
                            ?: database.lists.firstOrNull()?.id
                        if (targetList != null) {
                            val created = vm.addTask(targetList, addTaskText)
                            if (created != null) {
                                addTaskText = ""
                                if (activeListId == null && activeSmart == SMART_MY_DAY) {
                                    vm.toggleMyDay(created.id)
                                }
                            }
                        }
                    },
                )
            },
        ) { padding ->
            if (incomplete.isEmpty() && completed.isEmpty()) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .padding(padding)
                        .padding(24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = emptyText(activeSmart, activeListId, searchQuery),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 14.sp,
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                ) {
                    if (incomplete.isNotEmpty()) {
                        items(incomplete, key = { it.id }) { task ->
                            TaskRow(
                                task = task,
                                listName = database.lists.firstOrNull { it.id == task.listId }?.displayName,
                                onToggleComplete = { vm.toggleComplete(task.id) },
                                onToggleImportant = { vm.toggleImportant(task.id) },
                                onClick = { selectedTaskId = task.id },
                            )
                        }
                    }
                    if (completed.isNotEmpty() && (activeSmart == SMART_COMPLETED || activeList != null || activeSmart == SMART_ALL)) {
                        item {
                            Column {
                                HorizontalDivider()
                                Text(
                                    text = "已完成 ${completed.size}",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                )
                            }
                        }
                        items(completed, key = { it.id }) { task ->
                            TaskRow(
                                task = task,
                                listName = database.lists.firstOrNull { it.id == task.listId }?.displayName,
                                onToggleComplete = { vm.toggleComplete(task.id) },
                                onToggleImportant = { vm.toggleImportant(task.id) },
                                onClick = { selectedTaskId = task.id },
                            )
                        }
                    }
                }
            }
        }
    }

    val selectedTask = database.tasks.firstOrNull { it.id == selectedTaskId }
    if (selectedTask != null) {
        TaskDetailSheet(
            task = selectedTask,
            listName = database.lists.firstOrNull { it.id == selectedTask.listId }?.displayName,
            onDismiss = { selectedTaskId = null },
            onUpdate = { vm.updateTask(it) },
            onDelete = {
                vm.deleteTask(selectedTask.id)
                selectedTaskId = null
            },
            onToggleComplete = { vm.toggleComplete(selectedTask.id) },
            onToggleImportant = { vm.toggleImportant(selectedTask.id) },
            onToggleMyDay = { vm.toggleMyDay(selectedTask.id) },
        )
    }

    if (settingsOpen) {
        SettingsSheet(
            darkMode = database.settings.darkMode,
            onToggleDarkMode = { vm.updateSettings { s -> s.copy(darkMode = !s.darkMode) } },
            onExport = {
                settingsOpen = false
                exportLauncher.launch("todo-db-backup-${Dates.today()}.json")
            },
            onImport = {
                settingsOpen = false
                importLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
            },
            onDismiss = { settingsOpen = false },
        )
    }

    if (newListDialogOpen) {
        AlertDialog(
            onDismissRequest = { newListDialogOpen = false },
            title = { Text("新建列表") },
            text = {
                OutlinedTextField(
                    value = newListName,
                    onValueChange = { newListName = it },
                    placeholder = { Text("列表名称") },
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.createList(newListName)
                    newListName = ""
                    newListDialogOpen = false
                }) { Text("创建") }
            },
            dismissButton = {
                TextButton(onClick = { newListDialogOpen = false }) { Text("取消") }
            },
        )
    }
}

@Composable
private fun DrawerContent(
    database: TodoDatabase,
    activeSmart: String,
    activeListId: String?,
    onSelectSmart: (String) -> Unit,
    onSelectList: (String) -> Unit,
    onNewList: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    ModalDrawerSheet(drawerContainerColor = colors.surface) {
        Column(Modifier.padding(horizontal = 12.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .padding(2.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = colors.primary)
                }
                Spacer(Modifier.width(8.dp))
                Text("To Do", fontWeight = FontWeight.Bold, fontSize = 17.sp)
            }

            SMART_LISTS.forEach { entry ->
                val count = countForSmart(database, entry.id)
                val selected = activeListId == null && activeSmart == entry.id
                NavigationDrawerItem(
                    label = { Text(entry.label) },
                    icon = { Text(entry.emoji, fontSize = 16.sp) },
                    badge = if (count > 0) ({ Text("$count", fontSize = 11.sp) }) else null,
                    selected = selected,
                    onClick = { onSelectSmart(entry.id) },
                    shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
                )
            }

            Spacer(Modifier.height(8.dp))
            HorizontalDivider()
            Spacer(Modifier.height(8.dp))

            database.lists.forEach { list ->
                val count = database.tasks.count { it.listId == list.id && !it.isCompleted }
                NavigationDrawerItem(
                    label = { Text(list.displayName, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    icon = { Text(list.emoji ?: "📋", fontSize = 16.sp) },
                    badge = if (count > 0) ({ Text("$count", fontSize = 11.sp) }) else null,
                    selected = activeListId == list.id,
                    onClick = { onSelectList(list.id) },
                    shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
                )
            }

            NavigationDrawerItem(
                label = { Text("新建列表", color = colors.primary) },
                icon = { Icon(Icons.Filled.Add, contentDescription = null, tint = colors.primary) },
                selected = false,
                onClick = onNewList,
                shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
            )

            Spacer(Modifier.height(8.dp))
            HorizontalDivider()
            Spacer(Modifier.height(8.dp))

            NavigationDrawerItem(
                label = { Text("设置") },
                icon = { Icon(Icons.Filled.Settings, contentDescription = null) },
                selected = false,
                onClick = onOpenSettings,
                shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
            )
            Spacer(Modifier.height(16.dp))
        }
    }
}

private fun countForSmart(db: TodoDatabase, smart: String): Int {
    val today = Dates.today()
    return when (smart) {
        SMART_MY_DAY -> db.tasks.count { it.myDayDate == today && !it.isCompleted }
        SMART_IMPORTANT -> db.tasks.count { it.isImportant && !it.isCompleted }
        SMART_PLANNED -> db.tasks.count { it.dueDate != null && !it.isCompleted }
        SMART_ALL -> db.tasks.count { !it.isCompleted }
        SMART_COMPLETED -> db.tasks.count { it.isCompleted }
        else -> 0
    }
}

private fun visibleTasks(db: TodoDatabase, smart: String, listId: String?, query: String): List<TodoTask> {
    val today = Dates.today()
    val base = when {
        listId != null -> db.tasks.filter { it.listId == listId }
        smart == SMART_MY_DAY -> db.tasks.filter { it.myDayDate == today }
        smart == SMART_IMPORTANT -> db.tasks.filter { it.isImportant }
        smart == SMART_PLANNED -> db.tasks.filter { it.dueDate != null }
        smart == SMART_ALL -> db.tasks
        smart == SMART_COMPLETED -> db.tasks.filter { it.isCompleted }
        else -> db.tasks
    }
    if (query.isBlank()) return base
    return base.filter {
        it.title.contains(query, ignoreCase = true) || it.body.contains(query, ignoreCase = true)
    }
}

private fun sortTasks(tasks: List<TodoTask>, sortBy: String, descending: Boolean): List<TodoTask> {
    val cmp: Comparator<TodoTask> = when (sortBy) {
        "importance" -> compareBy { t -> when (t.importance) { "high" -> 0; "normal" -> 1; else -> 2 } }
        "dueDate" -> compareBy { t -> t.dueDate ?: "9999-12-31" }
        "title" -> compareBy { t -> t.title.lowercase() }
        "createdDateTime" -> compareBy { t -> t.createdDateTime }
        else -> compareBy { t -> t.order }
    }
    return if (descending) tasks.sortedWith(cmp.reversed()) else tasks.sortedWith(cmp)
}

private fun emptyText(smart: String, listId: String?, query: String): String = when {
    query.isNotBlank() -> "没有找到「$query」"
    listId != null -> "这个列表还没有任务"
    smart == SMART_MY_DAY -> "今天还没有安排任务\n点下方输入框添加"
    smart == SMART_IMPORTANT -> "还没有标记为重要的任务"
    smart == SMART_PLANNED -> "还没有设置截止日期的任务"
    smart == SMART_COMPLETED -> "还没有完成的任务"
    else -> "还没有任务"
}

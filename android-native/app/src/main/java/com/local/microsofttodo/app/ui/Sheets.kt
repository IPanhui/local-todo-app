package com.local.microsofttodo.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.local.microsofttodo.app.data.ChecklistItem
import com.local.microsofttodo.app.data.TodoRepository
import com.local.microsofttodo.app.data.TodoTask
import com.local.microsofttodo.app.util.Dates
import java.time.Instant
import java.time.ZoneOffset

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskDetailSheet(
    task: TodoTask,
    listName: String?,
    onDismiss: () -> Unit,
    onUpdate: (TodoTask) -> Unit,
    onDelete: () -> Unit,
    onToggleComplete: () -> Unit,
    onToggleImportant: () -> Unit,
    onToggleMyDay: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val colors = MaterialTheme.colorScheme

    var title by remember(task.id) { mutableStateOf(task.title) }
    var body by remember(task.id) { mutableStateOf(task.body) }
    var newStep by remember(task.id) { mutableStateOf("") }
    var showDatePicker by remember { mutableStateOf(false) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CheckCircle(checked = task.isCompleted, onClick = onToggleComplete)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = {
                            title = it
                            onUpdate(task.copy(title = it))
                        },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text("任务标题") },
                        textStyle = MaterialTheme.typography.titleMedium,
                    )
                    if (listName != null) {
                        Spacer(Modifier.height(2.dp))
                        Text(listName, fontSize = 11.sp, color = colors.onSurfaceVariant)
                    }
                }
            }

            Spacer(Modifier.height(10.dp))

            OutlinedTextField(
                value = body,
                onValueChange = {
                    body = it
                    onUpdate(task.copy(body = it, bodyLastModifiedDateTime = Dates.nowIso()))
                },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("添加备注") },
                minLines = 2,
                maxLines = 6,
            )

            Spacer(Modifier.height(14.dp))
            Text("步骤", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = colors.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))

            task.checklistItems.forEach { item ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    CheckCircle(
                        checked = item.isChecked,
                        onClick = {
                            val next = task.checklistItems.map {
                                if (it.id == item.id) it.copy(isChecked = !it.isChecked) else it
                            }
                            onUpdate(task.copy(checklistItems = next))
                        },
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = item.displayName,
                        modifier = Modifier.weight(1f),
                        fontSize = 14.sp,
                    )
                    IconButton(onClick = {
                        onUpdate(task.copy(checklistItems = task.checklistItems.filterNot { it.id == item.id }))
                    }) {
                        Icon(Icons.Filled.Delete, contentDescription = "删除步骤", modifier = Modifier.size(18.dp))
                    }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = newStep,
                    onValueChange = { newStep = it },
                    placeholder = { Text("添加步骤", fontSize = 13.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = {
                        val text = newStep.trim()
                        if (text.isNotEmpty()) {
                            val item = ChecklistItem(
                                id = TodoRepository.newId("step"),
                                displayName = text,
                                isChecked = false,
                                createdDateTime = Dates.nowIso(),
                            )
                            onUpdate(task.copy(checklistItems = task.checklistItems + item))
                            newStep = ""
                        }
                    },
                    enabled = newStep.isNotBlank(),
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "添加步骤")
                }
            }

            Spacer(Modifier.height(14.dp))
            HorizontalDivider()
            Spacer(Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(onClick = onToggleImportant) {
                    Icon(
                        imageVector = if (task.isImportant) Icons.Filled.Star else Icons.Outlined.StarBorder,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(if (task.isImportant) "重要" else "设为重要", fontSize = 12.sp)
                }
                OutlinedButton(onClick = onToggleMyDay) {
                    Icon(Icons.Filled.LightMode, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (task.myDayDate == Dates.today()) "移出我的一天" else "我的一天", fontSize = 12.sp)
                }
                OutlinedButton(onClick = { showDatePicker = true }) {
                    Icon(Icons.Filled.CalendarMonth, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(Dates.dueLabel(task.dueDate) ?: "截止日期", fontSize = 12.sp)
                }
            }

            Spacer(Modifier.height(10.dp))
            TextButton(onClick = onDelete) {
                Text("删除任务", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (showDatePicker) {
        DueDateDialog(
            initial = task.dueDate,
            onDismiss = { showDatePicker = false },
            onPick = { date -> onUpdate(task.copy(dueDate = date)) },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DueDateDialog(initial: String?, onDismiss: () -> Unit, onPick: (String?) -> Unit) {
    val initialMillis = Dates.parseDate(initial)
        ?.atStartOfDay(ZoneOffset.UTC)
        ?.toInstant()
        ?.toEpochMilli()
    val state = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = {
                val millis = state.selectedDateMillis
                val date = millis?.let {
                    Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()
                }
                onPick(date)
                onDismiss()
            }) { Text("确定") }
        },
        dismissButton = {
            Row {
                TextButton(onClick = {
                    onPick(null)
                    onDismiss()
                }) { Text("清除") }
                TextButton(onClick = onDismiss) { Text("取消") }
            }
        },
    ) {
        DatePicker(state = state)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsSheet(
    darkMode: Boolean,
    onToggleDarkMode: () -> Unit,
    onExport: () -> Unit,
    onImport: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
        ) {
            Text("设置", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text("深色模式", fontSize = 15.sp)
                    Text("跟随个人偏好", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(checked = darkMode, onCheckedChange = { onToggleDarkMode() })
            }

            Spacer(Modifier.height(18.dp))
            HorizontalDivider()
            Spacer(Modifier.height(14.dp))

            Text("数据", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))

            Button(onClick = onExport, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(8.dp)) {
                Text("导出备份（todo-db.json）")
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = onImport, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(8.dp)) {
                Text("导入电脑版 todo-db.json")
            }

            Spacer(Modifier.height(18.dp))
            Text(
                "Microsoft To Do 本地版 · 安卓原生 v1.2.9",
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

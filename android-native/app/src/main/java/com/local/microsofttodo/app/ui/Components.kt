package com.local.microsofttodo.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.local.microsofttodo.app.data.TodoTask
import com.local.microsofttodo.app.util.Dates

@Composable
fun CheckCircle(checked: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    Box(
        modifier = modifier
            .size(24.dp)
            .clip(CircleShape)
            .background(if (checked) colors.primary else Color.Transparent)
            .border(1.5.dp, if (checked) colors.primary else colors.outline, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (checked) {
            Icon(
                imageVector = Icons.Filled.Check,
                contentDescription = "标记为未完成",
                tint = colors.onPrimary,
                modifier = Modifier.size(15.dp),
            )
        }
    }
}

@Composable
fun TaskRow(
    task: TodoTask,
    listName: String?,
    onToggleComplete: () -> Unit,
    onToggleImportant: () -> Unit,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val completed = task.isCompleted

    val subtitleParts = buildList {
        if (listName != null) add(listName)
        task.dueDate?.let { add(Dates.dueLabel(it) ?: it) }
        if (task.checklistItems.isNotEmpty()) {
            val done = task.checklistItems.count { it.isChecked }
            add("$done/${task.checklistItems.size} 步骤")
        }
        if (task.recurrence != null) add("重复")
        if (task.attachments.isNotEmpty()) add("${task.attachments.size} 个附件")
        if (task.myDayDate == Dates.today()) add("我的一天")
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        CheckCircle(checked = completed, onClick = onToggleComplete, modifier = Modifier.padding(top = 2.dp))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = task.title.ifBlank { "（无标题）" },
                fontSize = 15.sp,
                lineHeight = 20.sp,
                fontWeight = if (task.isImportant) FontWeight.SemiBold else FontWeight.Normal,
                color = if (completed) colors.onSurfaceVariant else colors.onSurface,
                textDecoration = if (completed) TextDecoration.LineThrough else null,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (subtitleParts.isNotEmpty()) {
                Spacer(Modifier.height(3.dp))
                Text(
                    text = subtitleParts.joinToString(" · "),
                    fontSize = 11.5.sp,
                    color = if (Dates.isOverdue(task.dueDate) && !completed) TodoRed else colors.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Spacer(Modifier.width(8.dp))
        IconButton(onClick = onToggleImportant, modifier = Modifier.size(32.dp)) {
            Icon(
                imageVector = if (task.isImportant) Icons.Filled.Star else Icons.Outlined.StarBorder,
                contentDescription = "重要",
                tint = if (task.isImportant) Color(0xFFE8A33D) else colors.onSurfaceVariant,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

@Composable
fun AddTaskBar(
    value: String,
    onValueChange: (String) -> Unit,
    onSubmit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = MaterialTheme.colorScheme
    Surface(color = colors.surface, tonalElevation = 2.dp, modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .navigationBarsPadding()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(24.dp)
                    .clip(CircleShape)
                    .border(1.5.dp, colors.primary, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Add,
                    contentDescription = null,
                    tint = colors.primary,
                    modifier = Modifier.size(16.dp),
                )
            }
            Spacer(Modifier.width(10.dp))
            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                placeholder = { Text("添加任务", fontSize = 14.sp) },
                singleLine = true,
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(6.dp),
                textStyle = LocalTextStyle.current.copy(fontSize = 14.sp),
            )
            Spacer(Modifier.width(8.dp))
            IconButton(onClick = onSubmit, enabled = value.isNotBlank()) {
                Icon(
                    imageVector = Icons.Filled.Send,
                    contentDescription = "添加",
                    tint = if (value.isNotBlank()) colors.primary else colors.outline,
                )
            }
        }
    }
}

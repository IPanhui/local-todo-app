package com.local.microsofttodo.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.local.microsofttodo.app.data.AppSettings
import com.local.microsofttodo.app.data.STATUS_COMPLETED
import com.local.microsofttodo.app.data.STATUS_NOT_STARTED
import com.local.microsofttodo.app.data.TodoDatabase
import com.local.microsofttodo.app.data.TodoList
import com.local.microsofttodo.app.data.TodoRepository
import com.local.microsofttodo.app.data.TodoTask
import com.local.microsofttodo.app.util.Dates
import kotlinx.coroutines.flow.StateFlow

class TodoViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = TodoRepository(app)

    val db: StateFlow<TodoDatabase?> = repo.db

    init {
        repo.load()
    }

    fun toggleComplete(taskId: String) = updateTask(taskId) { t ->
        if (t.isCompleted) {
            t.copy(status = STATUS_NOT_STARTED, completedDateTime = null)
        } else {
            t.copy(status = STATUS_COMPLETED, completedDateTime = Dates.nowIso())
        }
    }

    fun toggleImportant(taskId: String) = updateTask(taskId) { t ->
        t.copy(importance = if (t.isImportant) "normal" else "high")
    }

    fun toggleMyDay(taskId: String) = updateTask(taskId) { t ->
        if (t.myDayDate == Dates.today()) t.copy(myDayDate = null) else t.copy(myDayDate = Dates.today())
    }

    fun setDueDate(taskId: String, date: String?) = updateTask(taskId) { it.copy(dueDate = date) }

    fun updateTask(task: TodoTask) {
        repo.mutate { d -> d.copy(tasks = d.tasks.map { if (it.id == task.id) task else it }) }
    }

    fun deleteTask(taskId: String) {
        repo.mutate { d -> d.copy(tasks = d.tasks.filterNot { it.id == taskId }) }
    }

    fun addTask(listId: String, title: String, dueDate: String? = null): TodoTask? {
        val trimmed = title.trim()
        if (trimmed.isEmpty()) return null
        val task = TodoTask(
            id = TodoRepository.newId("task"),
            listId = listId,
            title = trimmed,
            status = STATUS_NOT_STARTED,
            importance = "normal",
            dueDate = dueDate,
            order = System.currentTimeMillis().toDouble(),
            createdDateTime = Dates.nowIso(),
        )
        repo.mutate { d -> d.copy(tasks = d.tasks + task) }
        return task
    }

    fun createList(name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return
        val maxOrder = db.value?.lists?.maxOfOrNull { it.order } ?: 0.0
        val list = TodoList(
            id = TodoRepository.newId("list"),
            displayName = trimmed,
            order = maxOrder + 1.0,
            createdDateTime = Dates.nowIso(),
        )
        repo.mutate { d -> d.copy(lists = d.lists + list) }
    }

    fun renameList(listId: String, name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return
        repo.mutate { d -> d.copy(lists = d.lists.map { if (it.id == listId) it.copy(displayName = trimmed) else it }) }
    }

    fun deleteList(listId: String) {
        repo.mutate { d ->
            val remaining = d.lists.filterNot { it.id == listId }
            if (remaining.isEmpty()) d
            else d.copy(lists = remaining, tasks = d.tasks.filterNot { it.listId == listId })
        }
    }

    fun updateSettings(block: (AppSettings) -> AppSettings) {
        repo.mutate { d -> d.copy(settings = block(d.settings)) }
    }

    fun importText(text: String): Boolean = repo.importText(text)

    fun exportText(): String = repo.exportText()

    private fun updateTask(taskId: String, block: (TodoTask) -> TodoTask) {
        repo.mutate { d -> d.copy(tasks = d.tasks.map { if (it.id == taskId) block(it) else it }) }
    }
}

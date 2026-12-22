/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Reviewed public help snapshot. Never export arbitrary spaces or drafts.
export const guide = [
  {
    id: "help-1",
    rev: 1,
    title: "Как загрузить документ или таблицу",
    body: "Откройте нужное пространство и папку. Перетащите файл в окно Doclio или нажмите «Загрузить» и выберите файл. Для текста подойдут Markdown (.md) и Word (.docx), для таблиц — Excel (.xlsx) и CSV. Проверьте предварительный просмотр и предупреждения импорта. Сверьте заголовки, даты, значения и объединённые ячейки. Опубликуйте документ, когда он готов. Для загрузки нужны права редактирования.",
  },
  {
    id: "help-2",
    rev: 1,
    title: "Как закрепить шапку таблицы и изменить ширину столбца",
    body: "Откройте документ с таблицей. В просмотре нажмите «Шапка» на панели таблицы и прокрутите строки. Чтобы изменить ширину колонки, потяните границу в заголовке столбца. Для изменения содержимого нажмите «Редактировать», внесите правки в ячейки и опубликуйте новую версию.",
  },
  {
    id: "help-3",
    rev: 1,
    title: "Как сортировать, фильтровать и выгрузить таблицу в Excel",
    body: "Откройте меню столбца в заголовке таблицы. Выберите порядок сортировки или оставьте нужные значения в фильтре. Чтобы вернуть все строки, сбросьте фильтры. Для экспорта нажмите «Выборка XLSX» или «Вся таблица XLSX» на панели таблицы. Без фильтра выберите «Скачать XLSX». Проверьте выгруженные строки. Сохраните исходный Excel отдельно, если нужны оригинальные формулы и оформление.",
  },
  {
    id: "help-4",
    rev: 1,
    title: "Как создать документ и опубликовать черновик",
    body: "Войдите в пространство, выберите папку и создайте документ. Укажите название. Наберите текст в редакторе или переключитесь на Markdown. Черновик можно продолжить в разделе «Черновики». Перед публикацией проверьте пространство и папку. Нажмите «Опубликовать». Если появилась более новая версия, сравните изменения и перенесите нужные правки.",
  },
  {
    id: "help-5",
    rev: 1,
    title: "Как посмотреть историю версий и восстановить документ",
    body: "Откройте документ и его историю версий. Выберите публикацию, проверьте автора и дату, сравните текст. Восстановление старой редакции создаёт новую версию. Для удалённой страницы откройте «Корзину», найдите документ и выберите восстановление. Если действие недоступно, обратитесь к владельцу пространства.",
  },
  {
    id: "help-6",
    rev: 1,
    title: "Как настроить права доступа к пространству",
    body: "Владелец открывает настройки пространства и назначает роли пользователям или группам. Читатель просматривает публикации. Редактор может готовить изменения. Владелец управляет доступом. Если убрать личное разрешение, проверьте членство пользователя в группах. Действует наиболее широкая из назначенных ролей.",
  },
  {
    id: "help-7",
    rev: 2,
    title: "Как подключить Codex или другого агента по MCP",
    body: "Откройте «Настройки» → «API и MCP». Выберите срок действия токена и задайте для каждого пространства «Нет доступа», «Только чтение» или «Чтение и черновики». Агент может искать и читать опубликованные документы во всех разрешённых пространствах. Для нового черновика укажите, в каком пространстве его создать. У действующего токена нажмите «Изменить права», чтобы обновить доступ без замены секрета. Сохраните секрет в защищённом хранилище клиента. Нажмите «Скопировать промпт для агента» и передайте инструкцию агенту. Токен в чат не вставляйте. Агент с правом записи готовит черновик. Владелец токена проверяет и публикует его. Чтобы отключить агента, отзовите его токен.",
  },
  {
    id: "help-8",
    rev: 1,
    title: "Как искать документы и пользоваться чатом «Спросить Doclio»",
    body: "Для поиска по названию и содержимому воспользуйтесь строкой поиска сверху. В «Спросить Doclio» выберите область поиска и задайте вопрос. Откройте источники под ответом и сверьте данные. Область «Справка Doclio» использует только встроенное руководство. Вопросы по справке задаются отдельно и не попадают в историю. Если модель недоступна, переключитесь на «Поиск» для чтения фрагментов.",
  },
];

export const guideEn = [
  ["Upload a document or spreadsheet", "Open a space and folder where you can edit. Drag the file into Doclio or choose Upload. Use Markdown (.md) or Word (.docx) for text, Excel (.xlsx) or CSV for tables. Review the preview and warnings, especially headers, dates and merged cells. Publish when ready."],
  ["Pin table headers and resize columns", "In the document viewer, use the header pin on the table toolbar to keep column headings visible while scrolling. Drag a column boundary in the header to resize it. Choose Edit to change cells, then publish the new version."],
  ["Sort, filter and export a table to Excel", "Open a column menu to sort rows or filter values. Reset filters to see all rows. On the table toolbar download XLSX, or choose between filtered rows and the entire table when filters are active. Check the export and keep the original workbook for formulas and formatting."],
  ["Create a document and publish a draft", "Open a space, select a folder and create a document. Enter a title and write in the editor or switch to Markdown. Review your draft and publish it to share it with readers."],
  ["Review version history and restore documents", "Open version history to compare changes and check the author and date. Restoring an older version creates a new version. For deleted pages open Trash and restore the document. Contact the space owner if you lack access."],
  ["Manage space permissions", "Space owners can assign roles to users or groups in space settings. Readers see published documents. Editors can create drafts and publish changes. Owners manage access."],
  ["Connect Codex or another agent via MCP", "Open Settings → API and MCP. Set an expiration date and choose no access, read only, or read and draft access per space. Agents can search and read published pages in allowed spaces. Specify a target space for a new draft. Store the token in your client’s secret store and copy the agent prompt. Never paste tokens into chat. Review and publish drafts yourself. Edit permissions without rotating the token or revoke it to disconnect."],
  ["Search documents and use Ask Doclio", "Search titles and content in the top bar. In Ask Doclio select a scope and enter your question. Check cited sources before acting on an answer. Choose Doclio Help to search these instructions separately from team documents."],
].map(([title, body], index) => ({ id: guide[index].id, rev: guide[index].rev, title, body }));

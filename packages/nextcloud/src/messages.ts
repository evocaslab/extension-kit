// The wording of every `NextcloudError`, in the two languages of the kit.
import type { NextcloudKey } from "./errors";

export const nextcloudEn: Readonly<Record<NextcloudKey, string>> = {
  "error.url": "That is not a web address. Open the folder in Nextcloud and copy the whole address from the address bar.",
  "error.https": "The server address must start with https://",
  "error.notFiles":
    "That address is not a Nextcloud Files folder. Open the folder in Nextcloud and copy the whole address.",
  "error.path": "That folder path is not valid.",
  "error.saveServer": "The folder to save to must be on the same server as the source folder.",
  "error.unreachable":
    "The server could not be reached. Check the connection, and that you are still signed in to Nextcloud.",
  "error.redirected":
    "The server {from} sends this request on to {to}, so it was stopped. If the server has moved, open the folder at its new address and use that address. Otherwise sign in to it in this browser and try again.",
  "error.redirectedSave":
    "Nothing was saved: the server {from} sends the file on to {to}. Open the folder at its real address, use that address and save again.",
  "error.redirectedUnknown":
    "The server {from} sends this request on to an address that the extension cannot see, so it was stopped. Open the folder in this browser, sign in if asked, and use the address the browser shows then.",
  "error.signIn": "Not signed in. Sign in to Nextcloud in this browser, then try again.",
  "error.list": "Could not list the folder: {why}.",
  "error.read": "Could not read {name}: {why}.",
  "error.save": "Could not save {name}: {why}.",
  "error.exists": "Could not save {name}: a file with that name already exists.",
  "error.folder": "Could not check the folder {dir}: {why}.",
  "error.createFolder": "Could not create the folder {dir}: {why}.",
  "error.delete": "Could not delete {name}: {why}.",
  "error.withReason": "{error} The server says: {reason}",
  "why.401": "you are not signed in; sign in to Nextcloud in this browser and try again",
  "why.403": "the server does not allow it for your account; ask the folder's owner for access",
  "why.save403":
    "the server does not allow it: your account may not create files in this folder, or a rule of the server blocks this file. Choose another folder, download the file instead, or ask the folder's owner for permission",
  "why.404": "it does not exist; check the folder address",
  "why.412": "a file with that name already exists; choose another file name",
  "why.413":
    "the file is too large for the server, or there is no space left; free some space or choose another folder",
  "why.423": "the file is locked (is it open in an editor?); close it and try again",
  "why.507": "there is no space left; free some space or choose another folder",
  "why.other": "the server answered {status}",
};

export const nextcloudUk: Readonly<Record<NextcloudKey, string>> = {
  "error.url": "Це не вебадреса. Відкрийте теку в Nextcloud і скопіюйте повну адресу з адресного рядка.",
  "error.https": "Адреса сервера має починатися з https://",
  "error.notFiles": "Ця адреса не веде до теки Nextcloud Files. Відкрийте теку в Nextcloud і скопіюйте повну адресу.",
  "error.path": "Шлях до теки недійсний.",
  "error.saveServer": "Тека для збереження має бути на тому самому сервері, що й вихідна тека.",
  "error.unreachable":
    "Не вдалося зв'язатися із сервером. Перевірте з'єднання й чи ви досі увійшли в Nextcloud.",
  "error.redirected":
    "Сервер {from} переспрямовує цей запит на {to}, тому його зупинено. Якщо сервер переїхав, відкрийте теку за новою адресою й скористайтеся нею. Інакше увійдіть на сервер у цьому браузері та повторіть спробу.",
  "error.redirectedSave":
    "Нічого не збережено: сервер {from} переспрямовує файл на {to}. Відкрийте теку за її справжньою адресою, скористайтеся цією адресою та збережіть ще раз.",
  "error.redirectedUnknown":
    "Сервер {from} переспрямовує цей запит на адресу, якої розширення не бачить, тому його зупинено. Відкрийте теку в цьому браузері, увійдіть, якщо потрібно, і скористайтеся адресою, яку тоді покаже браузер.",
  "error.signIn": "Вхід не виконано. Увійдіть у Nextcloud у цьому браузері та повторіть спробу.",
  "error.list": "Не вдалося переглянути теку: {why}.",
  "error.read": "Не вдалося прочитати {name}: {why}.",
  "error.save": "Не вдалося зберегти {name}: {why}.",
  "error.exists": "Не вдалося зберегти {name}: файл із такою назвою вже існує.",
  "error.folder": "Не вдалося перевірити теку {dir}: {why}.",
  "error.createFolder": "Не вдалося створити теку {dir}: {why}.",
  "error.delete": "Не вдалося видалити {name}: {why}.",
  "error.withReason": "{error} Сервер повідомляє: {reason}",
  "why.401": "ви не ввійшли; увійдіть у Nextcloud у цьому браузері та повторіть спробу",
  "why.403": "сервер не дозволяє це для вашого облікового запису; попросіть доступ у власника теки",
  "why.save403":
    "сервер не дозволяє: ваш обліковий запис, можливо, не може створювати файли в цій теці, або правило сервера блокує цей файл. Оберіть іншу теку, завантажте файл або попросіть дозвіл у власника теки",
  "why.404": "її не існує; перевірте адресу теки",
  "why.412": "файл із такою назвою вже існує; оберіть іншу назву",
  "why.413": "файл завеликий для сервера або немає місця; звільніть місце чи оберіть іншу теку",
  "why.423": "файл заблоковано (можливо, він відкритий у редакторі); закрийте його та повторіть спробу",
  "why.507": "немає місця; звільніть місце чи оберіть іншу теку",
  "why.other": "сервер відповів {status}",
};

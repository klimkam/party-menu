// Состояние текущего пользователя, общее для всех экранов.
export const session = {
  ready: false, // Firebase ответил, кто мы
  user: null, // Firebase User | null
  profile: null, // {nickname, allergies, avoids} | null
  loadError: false, // не удалось загрузить профиль
};

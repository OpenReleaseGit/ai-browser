// Google's apps: the panel in the strip and the new tab page draw the same list, in the order the person gave it.
'use strict';
// Picture, name, address, and for apps people keep open once, the address that says a tab already is that app.
const GOOGLE = [
  ['gmail', 'Gmail', 'mail.google.com', /^mail\.google\.com\/mail\//], ['drive', 'Drive', 'drive.google.com', /^drive\.google\.com\/drive\//], ['docs', 'Docs', 'docs.google.com/document/'], ['sheets', 'Sheets', 'docs.google.com/spreadsheets/'],
  ['slides', 'Slides', 'docs.google.com/presentation/'], ['calendar', 'Calendar', 'calendar.google.com', /^calendar\.google\.com\//], ['meet', 'Meet', 'meet.google.com'], ['chat', 'Chat', 'chat.google.com', /^(chat\.google\.com\/|mail\.google\.com\/chat\/)/],
  ['photos', 'Photos', 'photos.google.com', /^photos\.google\.com\//], ['youtube', 'YouTube', 'www.youtube.com'], ['maps', 'Maps', 'www.google.com/maps'], ['keep', 'Keep', 'keep.google.com', /^keep\.google\.com\//],
  ['gemini', 'Gemini', 'gemini.google.com', /^gemini\.google\.com\//], ['contacts', 'Contacts', 'contacts.google.com', /^contacts\.google\.com\//], ['tasks', 'Tasks', 'tasks.google.com', /^tasks\.google\.com\//], ['forms', 'Forms', 'docs.google.com/forms/'],
  ['translate', 'Translate', 'translate.google.com'], ['sites', 'Sites', 'sites.google.com/new'], ['music', 'Music', 'music.youtube.com', /^music\.youtube\.com\//], ['play', 'Play', 'play.google.com/store'],
  ['classroom', 'Classroom', 'classroom.google.com', /^classroom\.google\.com\//], ['voice', 'Voice', 'voice.google.com', /^voice\.google\.com\//], ['earth', 'Earth', 'earth.google.com/web/'], ['vids', 'Vids', 'docs.google.com/videos/'],
].map(([id, name, at, one]) => ({ id, name, url: 'https://' + at, one }));
const FIRST = 12;  // shown on the new tab page, and in the panel before More
/** All apps: those in `order` (names split by commas) come first, anything it does not mention follows. */
const googleApps = (order) => {
  const wanted = [...new Set((order || '').split(','))].map((id) => GOOGLE.find((a) => a.id === id)).filter(Boolean);
  return [...wanted, ...GOOGLE.filter((a) => !wanted.includes(a))];
};
const appPic = (id) => h('img', { src: `/google/${id}.svg`, alt: '', draggable: false });

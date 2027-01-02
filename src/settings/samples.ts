import type { BookHighlight } from '~/models';
import { hash } from '~/utils';
import { withBlockIds } from '~/utils/highlightIdentity';

// Original sample passages. No user notes or Amazon requests are needed for previews.
const examples = [
  [
    'The Way of Kings (The Stormlight Archive)',
    'Brandon Sanderson',
    'Kings',
    'The smallest promise can hold a whole bridge crew together.',
    'Where could I make a smaller promise and keep it every day?',
    'A map tells you where a road ends. It can’t tell you who you’ll meet along the way.',
  ],
  [
    '三体（精装版）',
    '刘慈欣',
    '三体',
    '夜空中的每一颗星，都是一段遥远的往事。 看得越远，看到的过去就越久。',
    '和读书会聊聊时间与距离。',
    '在宇宙的尺度上，等待也许只是一瞬间。 有时候，一个问题比答案走得更远。',
  ],
  [
    'Getting Things Done (Revised Edition)',
    'David Allen',
    'GTD',
    'Before a project goes on the list, decide what your hands will actually do next.',
    'Rewrite my Monday list with a verb at the start of every item.',
    'Put the reminder where you will see it at the moment you can act on it.',
  ],
  [
    'Midnight in Cairo (Illustrated Edition)',
    'Raphael Cormack',
    'Cairo',
    'The city kept two clocks. One followed the sun and the other waited for the orchestra.',
    'Look for a map of the old theatre district.',
    'In the margins of a playbill, an entire neighbourhood comes back to life.',
  ],
];

export const samples = examples.map(([title, author, short, text, note, second], index) => {
  const asin = 'B000DEMO0' + String(index);
  const entry: BookHighlight = {
    book: {
      title,
      author,
      id: hash(title),
      asin,
      url: 'https://amazon.com/dp/' + asin,
      lastAnnotatedDate: new Date(2025, 3, 15),
    },
    highlights: withBlockIds([
      {
        id: hash(text),
        text,
        note,
        color: 'yellow',
        location: '842',
        page: '84',
        createdDate: new Date(2025, 3, 14),
      },
      {
        id: hash(second),
        text: second,
        color: 'blue',
        location: '1045',
        page: '127',
        createdDate: new Date(2025, 3, 15),
      },
    ]),
    metadata: {
      genres: [
        ['Fantasy', 'Epic Fantasy'],
        ['Science Fiction'],
        ['Business', 'Productivity'],
        ['History', 'Performing Arts'],
      ][index],
      publicationYear: [2010, 2014, 2015, 2021][index],
      rating: [4.8, 4.6, 4.4, 4.5][index],
      ratingCount: 120,
      description: 'A sample description from Apple Books.',
      appleBooksUrl: 'https://books.apple.com/',
      isbn: '978000000000' + String(index),
      pages: '428',
      publisher: 'Example Press',
      publicationDate: '2020',
    },
  };
  return { short, entry };
});

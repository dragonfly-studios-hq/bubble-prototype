import { flavorOf } from '@/front/flavor';

describe('flavorOf', () => {
  it('leaves a cat day as a plain moment with a cat', () => {
    const f = flavorOf('Komet (my cat) had a fun day', 2);
    expect(f).toMatchObject({ kind: 'moment', icon: 'cat.fill', next: [] });
  });

  it('calls moving away a major life update', () => {
    expect(flavorOf('I’m moving to seattle!')).toMatchObject({ kind: 'major', label: 'Major life update' });
    expect(flavorOf("I'm moving to seattle!").kind).toBe('major');
  });

  it('offers a poll and a plan for a question to everyone', () => {
    const f = flavorOf('Who wants to go to park on Sunday?');
    expect(f).toMatchObject({ kind: 'question', asksRec: false });
    expect(f.next).toEqual(['poll', 'plan']);
  });

  it('lets answers to a question for a place come with ratings', () => {
    expect(flavorOf('What’s the best place to get my nails done?')).toMatchObject({ kind: 'question', asksRec: true });
  });

  it('labels what someone read, and offers a rating and a cover', () => {
    const f = flavorOf('I read the world’s best book');
    expect(f).toMatchObject({ kind: 'action', label: 'Read', media: 'book', subject: '' });
    expect(f.next).toEqual(['rate', 'cover']);
  });

  it('takes the title out of what they are listening to', () => {
    const f = flavorOf('Listening to Blinding Lights on repeat');
    expect(f).toMatchObject({ kind: 'action', label: 'Listening', media: 'music', subject: 'Blinding Lights' });
    expect(flavorOf('Just watched "Past Lives" and I’m wrecked').subject).toBe('Past Lives');
  });

  it('offers a plan for going somewhere', () => {
    const f = flavorOf('I’m going to westfield on Friday');
    expect(f).toMatchObject({ kind: 'action', label: 'Going', subject: 'Westfield' });
    expect(f.next).toContain('plan');
  });

  it('marks congratulations and holidays as a celebration with stickers', () => {
    for (const text of ['Congrats!!', 'Happy birthday Maya', 'Happy Halloween everyone']) {
      const f = flavorOf(text);
      expect(f.kind).toBe('celebrate');
      expect(f.next).toEqual(['sticker']);
      expect(f.stickers!.length).toBeGreaterThan(0);
    }
    expect(flavorOf('Happy Halloween').label).toBe('Halloween');
  });

  it('turns a bare "best" into a poll', () => {
    expect(flavorOf('Best Ramen in the city')).toMatchObject({ kind: 'poll', next: ['poll'] });
  });

  it('marks a request for help as support and offers a plan', () => {
    expect(flavorOf('I need a hand in moving my stuff')).toMatchObject({ kind: 'support', next: ['plan'] });
  });

  it('is a moment when only photos came, and an update otherwise', () => {
    expect(flavorOf('', 1).kind).toBe('moment');
    expect(flavorOf('Rainy Tuesday vibes').kind).toBe('plain');
  });
});

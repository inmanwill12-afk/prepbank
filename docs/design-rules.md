# Design rules

Short on purpose. `npm run audit` in `tests/` measures the first group on every screen.

## Measured
| Rule | Why |
|---|---|
| Text contrast at least 4.5:1, or 3:1 for large text, in light and dark | [WCAG 2.2](https://www.w3.org/TR/WCAG22/#contrast-minimum) |
| Anything you tap is at least 24px, and about 44px on phones | 24px is the [WCAG minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). 44px suits thumbs. |
| Phone text boxes use 16px text or larger | iPhones zoom the page in when they are smaller |
| No sideways scrolling, and every new screen opens at the top | Students are mostly on phones |
| Every control and picture has a name | Screen readers |

| No gradients, frosted glass or colored stripe down the left of a box | Signs of an AI-made site, from [a reel will picked](https://www.instagram.com/reel/DcEJDHBTyPY/) |

## Don't look AI-made
From the same reel. The audit measures the first line of these in the table above; check the rest by eye.
- No purple-and-black, neon, rainbow or all-pastel color schemes. PrepBank is royal blue with one yellow.
- No rows of three matching cards. Use a list when things are choices.
- No emojis, sparkle icons, glowing blobs, dot grids or fake terminal windows.
- No made-up reviews or numbers. Show the real product instead, like the before and after on the sign-in screen.
- No long dashes and no "it's not this, it's that" lines.
- Nothing lifts, glows or slides when the mouse passes over it. Change the border or background color.
- Loading lists show grey placeholder rows, not a spinner or the word "Loading".

## By eye
1. **One main thing per screen.** One solid button. On the home screen it's adding a photo.
2. **Show the result before asking for effort.** Duolingo let people try a lesson before signing up and [daily users rose about 20%](https://taplytics.com/blog/duolingo-ab-test-onboarding). PrepBank still asks for an account first.
3. **The student's page is the star.** Menus stay quiet around the white sheet of paper.
4. **Yellow means "add your stuff".** Don't use it for decoration. Blue is for everything else you can press.
5. **Always say what is happening.** Waiting, saving, saved and failed each have words, and a failure has a button that fixes it.
6. **Never lose work.** Typed text, open guides and half-finished tests survive errors and switching apps.
7. **Check it at phone size first,** then laptop.

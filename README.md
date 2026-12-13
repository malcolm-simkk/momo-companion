# Momo’s Nook

Momo is a little 3D cat with round glasses and a plum scarf. He lives in a cozy room and you can play with him like a Talking Tom-style pet:

- **Talk**: turn on the mic and speak. Momo listens, then repeats you back in a squeaky voice while his mouth moves.
- **Stroke** his head to make him purr. **Pet** his head, belly, ears, paw (high five) or tail.
- **Feed** him salmon, milk, a cookie or a chili. **Play** yarn. Turn the **Lights** off for a nap.
- He blinks, breathes, twitches his ears, swishes his tail, follows your cursor, yawns, grooms, and dozes off if you ignore him.
- His Tummy, Joy and Energy needs and your friendship level are saved in the browser.

The playable 3D cat uses the supplied 57-frame `momo.gif` for coat and face textures, proportions and gesture timing. After the greeting, Momo explores the room and cycles through every gesture in a varied order. He wakes from short daytime naps on his own. Lights-off sleep lasts until you wake him. To request a particular move, type **wave**, **jump**, **bow**, **tilt**, **tap**, **wash**, **blink**, **walk** or **run** in chat. The WebGL rig interpolates hand-fitted joint tracks embedded in the GLB extras. Side and rear shapes are inferred. A generic glTF viewer shows the resting model.

Open `index.html` directly or serve the folder. Microphone playback stays on the device. To rebuild both the GLB and offline bundle, run `python source/build_model.py` with NumPy and Pillow installed.

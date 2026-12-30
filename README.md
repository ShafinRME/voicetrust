# VoiceTrust

**A voice check that knows when it is not sure.** Open it: https://shafinrme.github.io/voicetrust/

[Watch the demo, 80 seconds](docs/VoiceTrust_Demo.mp4) · [One-page summary](docs/VoiceTrust_One_Page_Summary.pdf) · [Four-page technical report](docs/VoiceTrust_Report.pdf)

Save your voice with three short sentences and two rows of numbers. Then say five random numbers and get one of three answers: the same, not the same, or not sure. It works in English and Bangla, on a phone or a computer, with no account.

You can also save up to three people and ask who is speaking, check an audio file from your device, look back at your last answers, and see your own voice as a live 3D landscape.

**Your voice stays on your device.** Recordings are processed in your browser and erased. Only two lists of 192 numbers are kept, in that browser, until you delete them. The website has no server of its own and no tracking. GitHub, which hosts the files, can see that a page was opened.

This is a research demo. Do not use it to protect anything important. It cannot detect a computer copy of a voice.

## How accurate it is

On people the system had never heard:

| | 40 English speakers, clean sound | 200 Bangladeshi speakers, short phone recordings |
|---|---|---|
| Equal error rate | 0.45% (95% interval 0.0% to 0.99%) | 2.2% (95% interval 1.7% to 2.9%) |

With its three answers, it let in 0.02% of strangers in the Bangladeshi test. The price: 12.0% of the right people were not let in after two tries. The Bangla recordings are much shorter. English cut to the same lengths has an error rate of 1.31%, so length explains about half of the difference. The rest may be language, phones, rooms or speakers.

With three saved people it is stricter: it recognised 76% of them, against 88% with one, and never named the wrong person in that test.

**Random numbers against recordings.** On people the system had never heard, the right five numbers were accepted at the first try 96.2% of the time in English, 99.2% in Indian English and 95.8% in Bangla, and 92.7% to 95.2% with noise. A recording with other numbers passed less than once in 2,000 times. For one of the ten Bangla speakers only 78% of right answers passed. Somebody with a recording of every digit could still join them.

## How it works

1. The browser turns speech into 80 frequency bands every 10 ms.
2. A neural network turns them into 192 numbers that describe the voice, not the words.
3. The numbers are compared with the saved ones, and the similarity becomes a probability, with a rule learned from English and Bangladeshi speakers.
4. At least 99% sure means yes or no. In between, it asks once more. If it is still not sure, the voice is not let in.

I built the website, the confidence rule and the tests, and trained the small network that hears the numbers. **I did not train the voice model**; it is a free one, credited below.

## Run it yourself

Download this folder and run `python -m http.server` in it. Then open http://localhost:8000.

## Credits and licences

| Part | Source | Licence |
|---|---|---|
| `vendor/voice-model.onnx` | [WeSpeaker](https://github.com/wenet-e2e/wespeaker) ECAPA-TDNN 512, trained on VoxCeleb2. Changed: weights stored as 16-bit numbers | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `vendor/digit-listener.onnx` | Trained by me on [Speech Commands v2](https://arxiv.org/abs/1804.03209) by P. Warden, Google (CC BY 4.0), English digits from India by Aiswarya, P. Chatterjee and B. Sen Bhattacharya, [BITS Pilani Goa](https://doi.org/10.5281/zenodo.4467898) (CC0), and [BanglaNum](https://www.kaggle.com/datasets/mirsayeed/banglanum-bengali-number-recognition-from-voice) by M. S. Mohammad and others (CC BY 4.0) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `vendor/ort*` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) by Microsoft | MIT, see `vendor/onnxruntime-LICENSE.txt` |
| `vendor/anek*.woff2` | [Anek Bangla](https://github.com/EkType/Anek) by Ek Type | SIL Open Font License 1.1, see `vendor/anek-LICENSE.txt` |
| `lib/home-data.js` | The landscape is the loudness of one LibriSpeech clip (2035-147960-0001). The two hills are the similarities of 200 speakers of OpenSLR 53 | CC BY 4.0 and CC BY-SA 4.0 |
| `vendor/rules.json` | Learned from [LibriSpeech](https://www.openslr.org/12) by V. Panayotov, G. Chen, D. Povey and S. Khudanpur (CC BY 4.0), [OpenSLR 53](https://www.openslr.org/53) by Google, noise from [DEMAND](https://zenodo.org/records/1227121) by J. Thiemann, N. Ito and E. Vincent (CC BY 4.0), and rooms from [OpenSLR 28](https://www.openslr.org/28) (Apache 2.0) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

The demo video contains digits from BanglaNum (CC BY 4.0), joined into strings. No other recordings are included here.

The report has not been peer reviewed. An AI assistant (Claude) helped with the code and the text; the report says how.

## Author

Md. Shafin Ahmed, Robotics and Mechatronics Engineering, University of Dhaka

# VoiceTrust

**A voice check that knows when it is not sure.** Open it: https://shafinrme.github.io/voicetrust/

Save your voice with three short sentences. Then check a voice and get one of three answers: the same, not the same, or not sure. It works in English and Bangla, on a phone or a computer, with no account.

You can also save up to three people and ask who is speaking, check an audio file from your device, look back at your last answers, and see your own voice as a live 3D landscape.

**Your voice stays on your device.** Recordings are processed in your browser and erased. Only 192 numbers are kept, in that browser, until you delete them. The website has no server of its own and no tracking. GitHub, which hosts the files, can see that a page was opened.

This is a research demo. Do not use it to protect anything important. It cannot yet tell a live voice from a recording.

## How accurate it is

On people the system had never heard:

| | 40 English speakers, clean sound | 200 Bangladeshi speakers, short phone recordings |
|---|---|---|
| Equal error rate | 0.38% (95% interval 0.0% to 1.0%) | 2.4% (95% interval 1.7% to 3.1%) |

With its three answers, it let in 0.02% of strangers in the Bangladeshi test. The price: 12.1% of the right people were not let in after two tries. The two groups differ in microphones, length and noise as well as language.

With three saved people it is stricter: it recognised 75% of them, against 88% with one, and never named the wrong person in that test.

## How it works

1. The browser turns speech into 80 frequency bands every 10 ms.
2. A neural network turns them into 192 numbers that describe the voice, not the words.
3. The numbers are compared with the saved ones, and the similarity becomes a probability, with a rule learned from English and Bangladeshi speakers.
4. At least 99% sure means yes or no. In between, it asks once more. If it is still not sure, the voice is not let in.

I built the website, the confidence rule and the tests. **I did not train the neural network**; it is a free model, credited below.

## Run it yourself

Download this folder and run `python -m http.server` in it. Then open http://localhost:8000.

## Credits and licences

| Part | Source | Licence |
|---|---|---|
| `vendor/voice-model.onnx` | [WeSpeaker](https://github.com/wenet-e2e/wespeaker) ECAPA-TDNN 512, trained on VoxCeleb2. Changed: weights stored as 16-bit numbers | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `vendor/ort*` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) by Microsoft | MIT, see `vendor/onnxruntime-LICENSE.txt` |
| `vendor/anek*.woff2` | [Anek Bangla](https://github.com/EkType/Anek) by Ek Type | SIL Open Font License 1.1, see `vendor/anek-LICENSE.txt` |
| `lib/home-data.js` | The landscape is the loudness of one LibriSpeech clip (2035-147960-0001). The two hills are the similarities of 200 speakers of OpenSLR 53 | CC BY 4.0 and CC BY-SA 4.0 |
| `vendor/rules.json` | Learned from [LibriSpeech](https://www.openslr.org/12) by V. Panayotov, G. Chen, D. Povey and S. Khudanpur (CC BY 4.0), [OpenSLR 53](https://www.openslr.org/53) by Google, noise from [DEMAND](https://zenodo.org/records/1227121) by J. Thiemann, N. Ito and E. Vincent (CC BY 4.0), and rooms from [OpenSLR 28](https://www.openslr.org/28) (Apache 2.0) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

No recordings are included here.

## Author

Md. Shafin Ahmed, Robotics and Mechatronics Engineering, University of Dhaka

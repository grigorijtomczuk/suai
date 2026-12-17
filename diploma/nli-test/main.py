import os

os.environ["OMP_NUM_THREADS"] = "1"
os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

model_checkpoint = "cointegrated/rubert-base-cased-nli-threeway"
tokenizer = AutoTokenizer.from_pretrained(model_checkpoint)
model = AutoModelForSequenceClassification.from_pretrained(model_checkpoint)

# Optional: Apple Silicon GPU acceleration (often bypasses buggy CPU paths)
device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
model.to(device)

text1 = "Сократ - человек, а все люди смертны."
text2 = "Сократ никогда не умрёт."
with torch.inference_mode():
    out = model(**tokenizer(text1, text2, return_tensors="pt").to(device))
    proba = torch.softmax(out.logits, -1).cpu().numpy()[0]
print({v: proba[k] for k, v in model.config.id2label.items()})

import sys, torch, numpy as np, onnx, onnxruntime as ort
from beat_this.inference import load_model
ckpt, out = sys.argv[1], sys.argv[2]
model = load_model(ckpt, "cpu")
class Wrap(torch.nn.Module):
    def __init__(s, m): super().__init__(); s.m = m
    def forward(s, spect):
        o = s.m(spect); return o["beat"], o["downbeat"]
w = Wrap(model).eval()
x = torch.randn(1, 1500, 128)
torch.onnx.export(w, (x,), out, input_names=["spect"], output_names=["beat", "downbeat"],
                  dynamic_axes={"spect": {1: "frames"}, "beat": {1: "frames"}, "downbeat": {1: "frames"}},
                  opset_version=17, dynamo=False)
m = onnx.load(out); onnx.checker.check_model(m)
sess = ort.InferenceSession(out)
for T in (1500, 777):
    x = torch.randn(1, T, 128).abs()
    with torch.no_grad(): rb, rd = w(x)
    ob, od = sess.run(None, {"spect": x.numpy()})
    print(T, ob.shape, float(np.abs(ob - rb.numpy()).max()), float(np.abs(od - rd.numpy()).max()))
print("params", sum(p.numel() for p in model.parameters()))

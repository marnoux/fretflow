import sys, os, torch, numpy as np, onnx, onnxruntime as ort
sys.path.insert(0, sys.argv[1])  # extracted lv_chordia wheel
from lv_chordia.chordnet_ismir_naive import ChordNet, SHIFT_HIGH, SHIFT_STEP, SPEC_DIM
cache = sys.argv[2]; outdir = sys.argv[3]
names = ['joint_chord_net_ismir_naive_v1.0_reweight(0.0,10.0)_s%d.best' % i for i in range(5)]
nets = []
for n in names:
    net = ChordNet(None); sd = torch.load(os.path.join(cache, n + '.sdict'), map_location='cpu', weights_only=False)
    net.load_state_dict(sd['net']); net.use_gpu = False; net.eval(); nets.append(net)

class Heads(torch.nn.Module):
    """CQT (1, T, 288) -> softmaxed heads, averaged over the given nets."""
    def __init__(s, nets): super().__init__(); s.nets = torch.nn.ModuleList(nets)
    def forward(s, cqt):
        x = cqt[:, :, SHIFT_HIGH*SHIFT_STEP:SHIFT_HIGH*SHIFT_STEP+SPEC_DIM]
        acc = None
        for net in s.nets:
            outs = [torch.softmax(o, dim=1) for o in net(x)]
            acc = outs if acc is None else [a + o for a, o in zip(acc, outs)]
        return tuple(a / len(s.nets) for a in acc)

out_names = ["triad", "bass", "seventh", "ninth", "eleventh", "thirteenth"]
for label, subset in (("s0", nets[:1]), ("ens5", nets)):
    m = Heads(subset).eval(); path = os.path.join(outdir, f"chords-{label}.onnx")
    x = torch.rand(1, 600, 288)
    torch.onnx.export(m, (x,), path, input_names=["cqt"], output_names=out_names,
        dynamic_axes={"cqt": {1: "frames"}, **{k: {0: "frames"} for k in out_names}}, opset_version=17, dynamo=False)
    onnx.checker.check_model(onnx.load(path))
    sess = ort.InferenceSession(path)
    for T in (600, 2345):
        x = torch.rand(1, T, 288) * 0.05
        with torch.no_grad(): ref = m(x)
        got = sess.run(None, {"cqt": x.numpy()})
        print(label, T, [tuple(g.shape) for g in got], max(float(np.abs(g - r.numpy()).max()) for g, r in zip(got, ref)))
    print(label, os.path.getsize(path))

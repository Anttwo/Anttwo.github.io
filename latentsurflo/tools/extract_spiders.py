"""Extract the paper's spider graphs (fig/spider_single_view.tex, fig/spider_multiview.tex: pgfplots polar axes,
values normalized by the best method on each benchmark) into the SPIDERS object of js/ls-data.js.
Usage: python3 extract_spiders.py <paper repo>   (prints the JS; paste it into ls-data.js)"""
import re, sys, json

REPO = sys.argv[1]
STYLE = {'spiderOurs': 'ours', 'spiderSurflo': 'surflo', 'spiderVolFill': 'volfill', 'spiderNOVAThreeR': 'nova3r',
         'spiderVGGTTSDF': 'vggt', 'spiderVGGTOmegaTSDF': 'omega', 'spiderDAThreeTSDF': 'da3'}
KEY = {'F-score': 'f1', 'Spread': 'spread', 'Precision': 'precision', 'Recall': 'recall', 'Normal error': 'normal_err'}


def parse(path):
    tex = open(path).read()
    out = {}
    for block in re.findall(r'\\begin\{tikzpicture\}\[baseline.*?\\end\{tikzpicture\}', tex, re.S):
        title = re.search(r'\{spider title[^}]*\}[^{]*\{([^}]*)\}', block)
        title = re.search(r'current bounding box\.south\) \{([^}]*)\}', block).group(1)
        axes = [(int(a), name) for a, name in re.findall(r'\(axis cs:(\d+),1\.17\) \{([^}]*)\}', block)]
        series = {}
        for style, coords in re.findall(r'\\addplot\[(\w+)\] coordinates \{([^}]*)\}', block):
            pts = [(int(a), float(v)) for a, v in re.findall(r'\((\d+),([\d.]+)\)', coords)][:-1]   # drop the closing point
            byangle = dict(pts)
            series[STYLE[style]] = [byangle[a] for a, _ in axes]
        out[KEY[title]] = {'label': title, 'axes': [{'name': n, 'angle': a} for a, n in axes], 'values': series}
    return out


res = {'sv': parse(REPO + '/fig/spider_single_view.tex'), 'mv': parse(REPO + '/fig/spider_multiview.tex')}
print('export const SPIDERS = ' + json.dumps(res, indent=1).replace('"', "'") + ';')

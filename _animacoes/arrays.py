"""Animações do artigo "Array x array dinâmico", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/arrays.py RemoverDuplicados AppendCrescendo
    manim-slides convert RemoverDuplicados assets/slides/arrays/remover-duplicados.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
    manim-slides convert AppendCrescendo assets/slides/arrays/append-crescendo.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
AMARELO = "#e0a400"
AMARELO_CLARO = "#fff1c7"
LARANJA = "#c2410c"
FONTE = "DejaVu Sans"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


class Celula(VGroup):
    def __init__(self, valor="", lado=1.0, vazia=False, **kw):
        super().__init__(**kw)
        self.quadrado = Square(lado, stroke_color=CINZA if vazia else AZUL, stroke_width=4,
                               fill_color=WHITE if vazia else AZUL_CLARO, fill_opacity=1)
        if vazia:
            self.quadrado = DashedVMobject(self.quadrado, num_dashes=16)
        self.valor = texto(str(valor), 32, weight=BOLD) if valor != "" else VMobject()
        self.add(self.quadrado, self.valor)


def linha_de_celulas(valores, lado=1.0, capacidade=None):
    capacidade = capacidade if capacidade is not None else len(valores)
    cels = VGroup(*[Celula(valores[i] if i < len(valores) else "", lado, vazia=i >= len(valores))
                    for i in range(capacidade)])
    cels.arrange(RIGHT, buff=0.12)
    return cels


def indices(cels):
    return VGroup(*[texto(f"[{i}]", 20, AZUL).next_to(c, UP, buff=0.15) for i, c in enumerate(cels)])


def ponteiro(nome, cor):
    seta = Arrow(DOWN * 0.1, UP * 0.7, buff=0, color=cor, stroke_width=6, max_tip_length_to_length_ratio=0.35)
    rot = texto(nome, 26, cor, weight=BOLD).next_to(seta, DOWN, buff=0.08)
    return VGroup(seta, rot)


class RemoverDuplicados(Slide):
    def construct(self):
        nums = [1, 1, 2, 3, 3, 4]
        titulo = texto("Remover duplicados de um array ordenado", 34, weight=BOLD).to_edge(UP, buff=0.5)
        cels = linha_de_celulas(nums, 1.1).shift(UP * 0.6)
        idx = indices(cels)
        legenda = texto("O primeiro número sempre é único. k = 1", 26).to_edge(DOWN, buff=0.9)
        contador = texto("k = 1", 30, LARANJA, weight=BOLD).to_corner(UR, buff=0.6).shift(DOWN * 0.7)

        self.play(Write(titulo), run_time=0.8)
        self.play(LaggedStart(*[FadeIn(c, shift=UP * 0.2) for c in cels], lag_ratio=0.1), FadeIn(idx))
        self.play(cels[0].quadrado.animate.set_fill(AZUL, 0.45), FadeIn(legenda), FadeIn(contador))

        pi = ponteiro("i", AMARELO).next_to(cels[1], DOWN, buff=0.15)
        pk = ponteiro("k", LARANJA).next_to(cels[1], DOWN, buff=0.15).shift(RIGHT * 0.32)
        pi.shift(LEFT * 0.32)
        self.play(FadeIn(pi), FadeIn(pk))
        self.next_slide()

        def troca_legenda(s):
            nova = texto(s, 26).to_edge(DOWN, buff=0.9)
            return Transform(legenda, nova)

        def poe(p, cel, lado):
            return p.animate.next_to(cel, DOWN, buff=0.15).shift(lado * 0.32)

        k = 1
        for i in range(1, len(nums)):
            self.play(poe(pi, cels[i], LEFT), poe(pk, cels[k], RIGHT), run_time=0.6)
            self.play(cels[i].quadrado.animate.set_stroke(AMARELO).set_fill(AMARELO_CLARO, 1),
                      cels[k - 1].quadrado.animate.set_stroke(AMARELO),
                      troca_legenda(f"nums[{i}] = {nums[i]}  é diferente do último único, nums[{k-1}] = {nums[k-1]}?"),
                      run_time=0.7)
            self.next_slide()
            if nums[i] != nums[k - 1]:
                self.play(troca_legenda(f"Sim! {nums[i]} é novo: escreve na posição k = {k}"), run_time=0.6)
                copia = cels[i].valor.copy()
                novo_valor = texto(str(nums[i]), 32, weight=BOLD).move_to(cels[k].quadrado)
                self.play(copia.animate.move_to(cels[k].quadrado).shift(UP * 0.0), FadeOut(cels[k].valor), run_time=0.8)
                self.remove(copia)
                cels[k].remove(cels[k].valor)
                cels[k].valor = novo_valor
                cels[k].add(novo_valor)
                self.add(novo_valor)
                nums[k] = nums[i]
                self.play(cels[k].quadrado.animate.set_fill(AZUL, 0.45).set_stroke(AZUL),
                          cels[i].quadrado.animate.set_stroke(AZUL).set_fill(AZUL_CLARO if i != k else AZUL, 1 if i != k else 0.45),
                          cels[k - 1].quadrado.animate.set_stroke(AZUL), run_time=0.5)
                k += 1
                novo_cont = texto(f"k = {k}", 30, LARANJA, weight=BOLD).move_to(contador)
                self.play(Transform(contador, novo_cont), run_time=0.4)
            else:
                self.play(troca_legenda(f"Não: {nums[i]} é repetido, então só segue em frente"), run_time=0.6)
                self.play(cels[i].quadrado.animate.set_stroke(AZUL).set_fill(AZUL_CLARO, 1),
                          cels[k - 1].quadrado.animate.set_stroke(AZUL), run_time=0.5)
            self.next_slide()

        self.play(FadeOut(pi), FadeOut(pk))
        chave = Brace(VGroup(*cels[:k]), DOWN, color=AZUL)
        rot = texto(f"k = {k} números únicos", 26, AZUL, weight=BOLD).next_to(chave, DOWN, buff=0.15)
        self.play(GrowFromCenter(chave), FadeIn(rot), troca_legenda("O resto do array não importa."),
                  *[cels[j].animate.set_opacity(0.35) for j in range(k, len(nums))])
        self.wait(0.5)


class AppendCrescendo(Slide):
    def construct(self):
        valores = [10, 20, 30, 40, 50]
        lado = 0.95
        titulo = texto("append: como o slice cresce", 34, weight=BOLD).to_edge(UP, buff=0.5)
        self.play(Write(titulo), run_time=0.8)

        y_atual = UP * 1.0
        y_novo = DOWN * 1.2
        rot_atual = texto("bloco atual", 22, CINZA)
        status = texto("len = 0   cap = 0", 30, LARANJA, weight=BOLD).to_corner(UR, buff=0.6).shift(DOWN * 0.7)
        legenda = texto("var s []int  →  slice vazio, sem bloco reservado", 26).to_edge(DOWN, buff=0.6)
        self.play(FadeIn(status), FadeIn(legenda))
        self.next_slide()

        def troca(m, s, **kw):
            novo = texto(s, kw.get("tam", 26), kw.get("cor", TINTA), weight=kw.get("peso", NORMAL)).move_to(m)
            if m is legenda:
                novo.to_edge(DOWN, buff=0.6)
            return Transform(m, novo)

        dados, cap = [], 0
        atual = VGroup()
        for v in valores:
            if len(dados) == cap:
                novo_cap = 1 if cap == 0 else cap * 2
                self.play(troca(legenda, f"append(s, {v}): cheio (len = cap = {cap}). Reserva um bloco com cap {novo_cap}"), run_time=0.7)
                novo = linha_de_celulas([], lado, novo_cap).move_to(y_novo).to_edge(LEFT, buff=2.6)
                rot_novo = texto("bloco novo", 22, AZUL).next_to(novo, LEFT, buff=0.35)
                self.play(FadeIn(novo, shift=UP * 0.2), FadeIn(rot_novo), run_time=0.7)
                self.next_slide()
                for j, d in enumerate(dados):
                    dest = Celula(d, lado).move_to(novo[j])
                    self.play(TransformFromCopy(atual[j], dest), run_time=0.45)
                    self.remove(novo[j])
                    novo.submobjects[j] = dest
                    self.add(dest)
                if len(dados):
                    self.next_slide()
                if len(atual):
                    self.play(troca(legenda, "Copiou tudo. O bloco antigo é liberado."), FadeOut(atual), FadeOut(rot_atual), run_time=0.7)
                cap = novo_cap
                grupo = VGroup(novo, rot_novo)
                self.play(grupo.animate.shift(y_atual - y_novo), run_time=0.6)
                self.remove(rot_novo)
                rot_atual = texto("bloco atual", 22, CINZA).next_to(novo, LEFT, buff=0.35)
                self.add(rot_atual)
                atual = novo
            else:
                self.play(troca(legenda, f"append(s, {v}): ainda tem espaço. Entra direto, sem copiar nada"), run_time=0.7)
            pos = len(dados)
            cel = Celula(v, lado).move_to(atual[pos])
            cel.quadrado.set_fill(AZUL, 0.45)
            self.play(FadeOut(atual[pos]), FadeIn(cel, shift=DOWN * 0.4), run_time=0.6)
            atual.submobjects[pos] = cel
            dados.append(v)
            self.play(troca(status, f"len = {len(dados)}   cap = {cap}", tam=30, cor=LARANJA, peso=BOLD), run_time=0.4)
            self.play(cel.quadrado.animate.set_fill(AZUL_CLARO, 1), run_time=0.3)
            self.next_slide()

        self.play(troca(legenda, "5 appends, 4 crescimentos: como a capacidade dobra, eles ficam cada vez mais raros"), run_time=0.7)
        self.wait(0.5)
